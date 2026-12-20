from io import BytesIO
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

from apps.notifications_app.models import WebPushSubscription

User = get_user_model()


def photo():
    buf = BytesIO()
    Image.new('RGB', (10, 10), 'pink').save(buf, 'JPEG')
    return SimpleUploadedFile('p.jpg', buf.getvalue(), content_type='image/jpeg')


@pytest.mark.django_db
def test_message_and_flame_send_web_push_to_partner(settings, tmp_path):
    settings.WEBPUSH_ASYNC = False
    settings.MEDIA_ROOT = tmp_path
    a = User.objects.create_user(username='pa', email='pa@example.com', password='Password123!')
    b = User.objects.create_user(username='pb', email='pb@example.com', password='Password123!')
    ca, cb = APIClient(), APIClient()
    ca.force_authenticate(user=a)
    cb.force_authenticate(user=b)
    code = ca.post(reverse('couple_create'), {'name': 'Duo'}).data['invitation_code']
    cb.post(reverse('couple_join'), {'code': code})

    assert len(cb.get('/api/notifications/webpush/').data['public_key']) > 80
    keys = {'p256dh': 'x' * 87, 'auth': 'y' * 22}
    bad = cb.post('/api/notifications/webpush/', {'endpoint': 'https://evil.example.com/x', 'keys': keys}, format='json')
    assert bad.status_code == 400
    ok = cb.post('/api/notifications/webpush/', {'endpoint': 'https://web.push.apple.com/abc', 'keys': keys}, format='json')
    assert ok.status_code == 201

    with patch('apps.notifications_app.webpush.webpush') as send:
        assert ca.post('/api/chat/send/', {'content': 'coucou'}).status_code == 201
        assert send.call_count == 1
        assert 'coucou' in send.call_args.kwargs['data']

        send.reset_mock()
        assert ca.post('/api/flames/instants/', {'media_file': photo()}, format='multipart').status_code == 201
        res = cb.post('/api/flames/instants/', {'media_file': photo()}, format='multipart')
        assert res.status_code == 201 and res.data['flame_increased']
        # B reçoit l'Instant de A, puis la flamme allumée (A n'a pas d'appareil abonné)
        assert send.call_count == 2

    assert cb.delete('/api/notifications/webpush/', {'endpoint': 'https://web.push.apple.com/abc'}, format='json').status_code == 204
    assert not WebPushSubscription.objects.exists()
