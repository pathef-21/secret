from rest_framework import generics, status, permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import DeviceToken, AppNotification, NotificationPreference, WebPushSubscription
from .webpush import get_vapid_keys, is_allowed_endpoint
from .serializers import (
    DeviceTokenSerializer,
    AppNotificationSerializer,
    NotificationPreferenceSerializer
)

class RegisterDeviceTokenView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        token = request.data.get('token')
        platform = request.data.get('platform', 'android')
        if not token:
            return Response({'detail': 'Token requis.'}, status=status.HTTP_400_BAD_REQUEST)

        device_token, created = DeviceToken.objects.update_or_create(
            token=token,
            defaults={
                'user': request.user,
                'platform': platform,
                'is_active': True
            }
        )
        return Response(DeviceTokenSerializer(device_token).data, status=status.HTTP_200_OK if not created else status.HTTP_201_CREATED)

class AppNotificationListView(generics.ListAPIView):
    serializer_class = AppNotificationSerializer
    permission_classes = (permissions.IsAuthenticated,)

    def get_queryset(self):
        return AppNotification.objects.filter(user=self.request.user)[:50]

class MarkNotificationReadView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request, notification_id):
        AppNotification.objects.filter(id=notification_id, user=request.user).update(is_read=True)
        return Response({'detail': 'Notification marquée comme lue.'}, status=status.HTTP_200_OK)

class MarkAllNotificationsReadView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        AppNotification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({'detail': 'Toutes les notifications marquées comme lues.'}, status=status.HTTP_200_OK)

class NotificationPreferencesView(generics.RetrieveUpdateAPIView):
    serializer_class = NotificationPreferenceSerializer
    permission_classes = (permissions.IsAuthenticated,)

    def get_object(self):
        obj, _ = NotificationPreference.objects.get_or_create(user=self.request.user)
        return obj


class WebPushView(APIView):
    """GET : clé publique. POST : abonner cet appareil. DELETE : le désabonner."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        return Response({'public_key': get_vapid_keys().public_key})

    def post(self, request):
        endpoint = str(request.data.get('endpoint') or '')
        keys = request.data.get('keys')
        keys = keys if isinstance(keys, dict) else {}
        p256dh = str(keys.get('p256dh') or '')
        auth = str(keys.get('auth') or '')
        if not (0 < len(p256dh) <= 200 and 0 < len(auth) <= 100
                and len(endpoint) <= 1000 and is_allowed_endpoint(endpoint)):
            return Response({'detail': 'Abonnement invalide.'}, status=status.HTTP_400_BAD_REQUEST)
        WebPushSubscription.objects.update_or_create(
            endpoint=endpoint,
            defaults={'user': request.user, 'p256dh': p256dh, 'auth': auth},
        )
        return Response({'detail': 'Appareil abonné.'}, status=status.HTTP_201_CREATED)

    def delete(self, request):
        WebPushSubscription.objects.filter(
            user=request.user, endpoint=str(request.data.get('endpoint') or '')
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
