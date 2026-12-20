"""Envoi de notifications Web Push (site installé sur l'écran d'accueil, Android et iPhone)."""
import base64
import json
import logging
import threading
from urllib.parse import urlparse

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.conf import settings
from django.db import connection
from pywebpush import WebPushException, webpush

from .models import VapidKeyPair, WebPushSubscription

logger = logging.getLogger(__name__)


def is_allowed_endpoint(endpoint):
    """Le serveur contacte l'adresse fournie par le navigateur : services push connus uniquement."""
    parsed = urlparse(endpoint)
    host = parsed.hostname or ''
    return parsed.scheme == 'https' and (
        host == 'fcm.googleapis.com'
        or host.endswith(('.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com'))
    )


def _b64url(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


def get_vapid_keys():
    keys = VapidKeyPair.objects.order_by('id').first()
    if keys:
        return keys
    private = ec.generate_private_key(ec.SECP256R1())
    private_raw = private.private_numbers().private_value.to_bytes(32, 'big')
    public_raw = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    keys, _ = VapidKeyPair.objects.get_or_create(
        id=1, defaults={'private_key': _b64url(private_raw), 'public_key': _b64url(public_raw)}
    )
    return keys


def _deliver(subscriptions, payload, private_key):
    expired = []
    for sub_id, endpoint, p256dh, auth in subscriptions:
        try:
            webpush(
                subscription_info={'endpoint': endpoint, 'keys': {'p256dh': p256dh, 'auth': auth}},
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={'sub': settings.VAPID_SUBJECT},
                ttl=86400,
                headers={'Urgency': 'high'},
                timeout=10,
            )
        except WebPushException as exc:
            status_code = getattr(exc.response, 'status_code', None)
            if status_code in (404, 410):
                expired.append(sub_id)
            else:
                logger.warning('Web push failed (status %s)', status_code)
        except Exception:
            logger.warning('Web push failed', exc_info=True)
    if expired:
        WebPushSubscription.objects.filter(id__in=expired).delete()


def _deliver_in_thread(*args):
    try:
        _deliver(*args)
    finally:
        connection.close()


def send_web_push(user, title, body, data):
    subscriptions = list(
        WebPushSubscription.objects.filter(user=user).values_list('id', 'endpoint', 'p256dh', 'auth')
    )
    if not subscriptions:
        return
    payload = json.dumps({'title': title, 'body': body, 'data': data})
    args = (subscriptions, payload, get_vapid_keys().private_key)
    if settings.WEBPUSH_ASYNC:
        # Ne pas faire attendre l'expéditeur pendant l'appel au service push
        threading.Thread(target=_deliver_in_thread, args=args, daemon=True).start()
    else:
        _deliver(*args)
