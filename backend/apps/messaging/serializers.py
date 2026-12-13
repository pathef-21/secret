from rest_framework import serializers
from .models import Message, MessageAttachment, MessageReaction, MessageReadStatus
from apps.accounts.serializers import UserSerializer

class MessageAttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = MessageAttachment
        fields = ('id', 'file', 'attachment_type', 'file_size', 'duration_seconds', 'thumbnail', 'created_at')

class MessageReactionSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = MessageReaction
        fields = ('id', 'user', 'emoji', 'created_at')

class MessageReadStatusSerializer(serializers.ModelSerializer):
    recipient = UserSerializer(read_only=True)

    class Meta:
        model = MessageReadStatus
        fields = ('id', 'recipient', 'status', 'status_updated_at')

class MessageSerializer(serializers.ModelSerializer):
    sender = UserSerializer(read_only=True)
    attachments = MessageAttachmentSerializer(many=True, read_only=True)
    reactions = MessageReactionSerializer(many=True, read_only=True)
    statuses = MessageReadStatusSerializer(many=True, read_only=True)
    reply_to_details = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            'id', 'conversation', 'sender', 'message_type', 'content',
            'reply_to', 'reply_to_instant', 'reply_to_details', 'attachments', 'reactions',
            'statuses', 'is_deleted', 'deleted_for_all', 'created_at', 'updated_at'
        )
        read_only_fields = ('id', 'conversation', 'sender', 'created_at', 'updated_at')

    def get_reply_to_details(self, obj):
        if obj.reply_to and not obj.reply_to.is_deleted:
            sender = obj.reply_to.sender
            sender_name = (
                sender.profile.nickname
                if hasattr(sender, 'profile') and sender.profile.nickname
                else (sender.first_name or sender.username)
            )
            return {
                'id': str(obj.reply_to.id),
                'sender_name': sender_name,
                'content': obj.reply_to.content[:60] if obj.reply_to.content else f"[{obj.reply_to.get_message_type_display()}]",
                'message_type': obj.reply_to.message_type,
                'is_instant': False,
            }
        if obj.reply_to_instant:
            inst = obj.reply_to_instant
            sender = inst.sender
            sender_name = (
                sender.profile.nickname
                if hasattr(sender, 'profile') and sender.profile.nickname
                else (sender.first_name or sender.username)
            )
            media_label = 'Vidéo' if inst.media_type == 'video' else 'Photo'
            preview = f"🔥 Instant ({media_label})"
            if inst.caption:
                preview = f"{preview} : {inst.caption[:50]}"
            media_url = inst.media_file.url if inst.media_file else ''
            request = self.context.get('request')
            if media_url and request and not media_url.startswith('http'):
                media_url = request.build_absolute_uri(media_url)
            if media_url:
                sep = '&' if '?' in media_url else '?'
                media_url = f"{media_url}{sep}v={inst.id}"
            return {
                'id': str(inst.id),
                'sender_name': sender_name,
                'content': preview,
                'message_type': 'instant',
                'is_instant': True,
                'media_type': inst.media_type,
                'media_url': media_url,
            }
        return None

class CreateMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Message
        fields = ('message_type', 'content', 'reply_to')

