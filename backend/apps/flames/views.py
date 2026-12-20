import logging
import os
import uuid
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import views, status, permissions
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from .models import Flame, DailyInstant, get_current_dakar_date
from .serializers import FlameSerializer
from apps.couples.permissions import IsCoupleMember
from apps.notifications_app.services import send_push_notification

logger = logging.getLogger(__name__)


def _serialize_instant_meta(instant, is_mine):
    if not instant:
        return None
    sender = instant.sender
    sender_name = (
        sender.profile.nickname
        if hasattr(sender, 'profile') and sender.profile.nickname
        else (sender.first_name or sender.username)
    )
    return {
        'id': str(instant.id),
        'media_type': instant.media_type,
        'caption': instant.caption,
        'sender_name': sender_name,
        'is_mine': is_mine,
        'instant_date': str(instant.instant_date),
        'viewed_by_partner': instant.viewed_by_partner,
        'can_view': (not is_mine) and (not instant.viewed_by_partner),
        'viewed_at': instant.viewed_at.isoformat() if instant.viewed_at else None,
        'created_at': instant.created_at.isoformat(),
    }


class FlameDetailView(views.APIView):
    permission_classes = (permissions.IsAuthenticated, IsCoupleMember)

    def get(self, request):
        couple = request.user.couple_membership.couple
        flame, _ = Flame.objects.get_or_create(couple=couple)
        flame.refresh_streak()
        serializer = FlameSerializer(flame, context={'request': request})
        return Response(serializer.data)


def notify_flame_lit(couple, streak):
    """Prévient les deux partenaires que la flamme du jour vient de s'allumer."""
    for member in couple.memberships.select_related('user'):
        try:
            send_push_notification(
                user=member.user,
                title='🔥 Flamme allumée !',
                body=f'Votre flamme est à {streak} jour{"s" if streak > 1 else ""}. Bravo à vous deux ❤️',
                data={'streak': streak},
                notification_type='flame',
            )
        except Exception:
            logger.exception('Flame notification failed')


class DailyInstantsView(views.APIView):
    permission_classes = (permissions.IsAuthenticated, IsCoupleMember)
    parser_classes = (MultiPartParser, FormParser)

    def get(self, request):
        user = request.user
        couple = user.couple_membership.couple
        today = get_current_dakar_date()
        partner = couple.get_partner_of(user)

        my_latest = (
            DailyInstant.objects.filter(couple=couple, sender=user, instant_date=today)
            .defer('file_data')
            .select_related('sender', 'sender__profile')
            .defer('sender__profile__avatar_data')
            .order_by('-created_at')
            .first()
        )

        partner_latest = None
        partner_sent_today = False
        partner_unviewed_count = 0
        if partner:
            partner_today_qs = (
                DailyInstant.objects.filter(couple=couple, sender=partner, instant_date=today)
                .defer('file_data')
                .select_related('sender', 'sender__profile')
                .defer('sender__profile__avatar_data')
                .order_by('-created_at')
            )
            partner_sent_today = partner_today_qs.exists()

            # Keep ALL unviewed Instants available across midnight until the partner views them (newest first)
            partner_unviewed_qs = (
                DailyInstant.objects.filter(couple=couple, sender=partner, viewed_by_partner=False)
                .defer('file_data')
                .select_related('sender', 'sender__profile')
                .defer('sender__profile__avatar_data')
                .order_by('-created_at')
            )
            partner_unviewed_count = partner_unviewed_qs.count()
            partner_latest = partner_unviewed_qs.first() or partner_today_qs.first()

        flame, _ = Flame.objects.get_or_create(couple=couple)
        flame.refresh_streak(today=today)
        return Response({
            'date': str(today),
            'my_sent_today': my_latest is not None,
            'partner_sent_today': partner_sent_today,
            'partner_unviewed_count': partner_unviewed_count,
            'my_instant': _serialize_instant_meta(my_latest, is_mine=True),
            'partner_instant': _serialize_instant_meta(partner_latest, is_mine=False),
            'flame': {
                'current_streak': flame.current_streak,
                'longest_streak': flame.longest_streak,
                'is_lit_today': flame.last_streak_date == today,
            },
        })

    def post(self, request):
        user = request.user
        couple = user.couple_membership.couple
        media_file = request.FILES.get('media_file') or request.FILES.get('file')
        if not media_file:
            return Response({'detail': 'Une photo ou vidéo est requise.'}, status=status.HTTP_400_BAD_REQUEST)

        media_type = (request.data.get('media_type') or 'image').strip().lower()
        if media_type not in ('image', 'video'):
            content_type = getattr(media_file, 'content_type', '') or ''
            media_type = 'video' if content_type.startswith('video/') else 'image'

        caption = (request.data.get('caption') or '').strip()[:160]
        today = get_current_dakar_date()

        # Guarantee a 100% unique filename per Instant so Render restarts or browser cache NEVER serve an old Instant
        orig_ext = os.path.splitext(getattr(media_file, 'name', '') or '')[1].lower()
        if not orig_ext or len(orig_ext) > 6:
            orig_ext = '.mp4' if media_type == 'video' else '.jpg'
        media_file.name = f"instant_{today.strftime('%Y%m%d')}_{uuid.uuid4().hex}{orig_ext}"

        raw_bytes = None
        mime_type = (getattr(media_file, 'content_type', '') or '')[:80]
        if (media_file.size or 0) <= 12 * 1024 * 1024:
            try:
                raw_bytes = media_file.read()
                media_file.seek(0)
            except Exception:
                raw_bytes = None

        instant = DailyInstant.objects.create(
            couple=couple,
            sender=user,
            instant_date=today,
            media_file=media_file,
            file_data=raw_bytes,
            mime_type=mime_type,
            media_type=media_type,
            caption=caption,
        )

        # Validate daily instant criterion for the Flame streak
        flame, _ = Flame.objects.get_or_create(couple=couple)
        flame_increased, current_streak = flame.record_instant(user)
        if flame_increased:
            notify_flame_lit(couple, current_streak)

        # Notify partner
        partner = couple.get_partner_of(user)
        if partner:
            sender_name = (
                user.profile.nickname
                if hasattr(user, 'profile') and user.profile.nickname
                else (user.first_name or user.username)
            )
            try:
                send_push_notification(
                    user=partner,
                    title=f"🔥 Instant de {sender_name}",
                    body="Nouvel Instant (photo/vidéo) à voir une seule fois !",
                    data={'type': 'instant', 'instant_id': str(instant.id)},
                    notification_type='flame',
                )
            except Exception:
                pass

        return Response({
            'instant': _serialize_instant_meta(instant, is_mine=True),
            'flame_increased': flame_increased,
            'current_streak': current_streak,
            'is_lit_today': flame.last_streak_date == today,
        }, status=status.HTTP_201_CREATED)


class ViewDailyInstantView(views.APIView):
    """
    Ouvre l'Instant du partenaire UNE SEULE FOIS.
    Toute tentative ultérieure renvoie 410 Gone.
    """
    permission_classes = (permissions.IsAuthenticated, IsCoupleMember)

    def post(self, request, instant_id):
        user = request.user
        couple = user.couple_membership.couple
        instant = get_object_or_404(DailyInstant, id=instant_id, couple=couple)

        if instant.sender_id == user.id:
            return Response(
                {'detail': 'Vous ne pouvez pas consommer votre propre Instant.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if instant.viewed_by_partner:
            return Response(
                {'detail': 'Cet Instant a déjà été vu (lecture unique) 🔥'},
                status=status.HTTP_410_GONE,
            )

        instant.viewed_by_partner = True
        instant.viewed_at = timezone.now()
        instant.save(update_fields=['viewed_by_partner', 'viewed_at'])

        media_url = instant.media_file.url if instant.media_file else ''
        if media_url and not media_url.startswith('http'):
            media_url = request.build_absolute_uri(media_url)
        if media_url:
            sep = '&' if '?' in media_url else '?'
            media_url = f"{media_url}{sep}v={instant.id}"

        sender = instant.sender
        sender_name = (
            sender.profile.nickname
            if hasattr(sender, 'profile') and sender.profile.nickname
            else (sender.first_name or sender.username)
        )

        return Response({
            'id': str(instant.id),
            'media_url': media_url,
            'media_type': instant.media_type,
            'caption': instant.caption,
            'sender_name': sender_name,
            'created_at': instant.created_at.isoformat(),
        }, status=status.HTTP_200_OK)


class ReplyDailyInstantView(views.APIView):
    """
    Permet de répondre à l'Instant du partenaire.
    La réponse est créée comme un message dans le chat du couple (avec aperçu de l'Instant)
    et diffusée immédiatement en temps réel via WebSocket.
    """
    permission_classes = (permissions.IsAuthenticated, IsCoupleMember)

    def post(self, request, instant_id):
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer
        from apps.messaging.models import Conversation, Message, MessageReadStatus
        from apps.messaging.serializers import MessageSerializer

        user = request.user
        couple = user.couple_membership.couple
        instant = get_object_or_404(DailyInstant, id=instant_id, couple=couple)

        if instant.sender_id == user.id:
            return Response(
                {'detail': 'Vous ne pouvez pas répondre à votre propre Instant.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        content = (request.data.get('content') or '').strip()
        if not content:
            return Response(
                {'detail': 'Le message de réponse ne peut pas être vide.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        conversation, _ = Conversation.objects.get_or_create(couple=couple)
        message = Message.objects.create(
            conversation=conversation,
            sender=user,
            message_type='text',
            content=content,
            reply_to_instant=instant,
        )

        # Record Flame activity
        flame, _ = Flame.objects.get_or_create(couple=couple)
        flame_increased, current_streak = flame.record_activity(user)

        # Create ReadStatus & push notification for partner
        partner = couple.get_partner_of(user)
        if partner:
            MessageReadStatus.objects.create(
                message=message,
                recipient=partner,
                status='sent',
            )
            sender_name = (
                user.profile.nickname
                if hasattr(user, 'profile') and user.profile.nickname
                else (user.first_name or user.username)
            )
            try:
                send_push_notification(
                    user=partner,
                    title=f"🔥 {sender_name} a répondu à ton Instant",
                    body=content[:100],
                    data={'type': 'message', 'message_id': str(message.id)},
                    notification_type='message',
                )
            except Exception:
                pass

        serialized = MessageSerializer(message, context={'request': request}).data

        # Broadcast in real time to the couple's chat room (JSON-safe payload)
        try:
            import json
            channel_layer = get_channel_layer()
            if channel_layer:
                ws_payload = json.loads(json.dumps(serialized, default=str))
                async_to_sync(channel_layer.group_send)(
                    f'chat_couple_{couple.id}',
                    {
                        'type': 'chat_message',
                        'message': ws_payload,
                    },
                )
        except Exception:
            pass

        serialized['flame_info'] = {
            'increased': flame_increased,
            'current_streak': current_streak,
        }
        return Response(serialized, status=status.HTTP_201_CREATED)
