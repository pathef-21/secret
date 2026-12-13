from datetime import date, timedelta
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.couples.models import Couple, CoupleMembership
from apps.flames.models import Flame, DailyInstant

User = get_user_model()


@pytest.mark.django_db
class TestFlameStreakReset:
    def setup_method(self):
        self.client = APIClient()
        self.user_a = User.objects.create_user(
            username='flame_a',
            email='flame_a@example.com',
            password='Password123!',
            first_name='Abdoulaye',
        )
        self.user_b = User.objects.create_user(
            username='flame_b',
            email='flame_b@example.com',
            password='Password123!',
            first_name='Fatou',
        )
        self.couple = Couple.objects.create(name='Flame Couple')
        CoupleMembership.objects.create(couple=self.couple, user=self.user_a, role='creator')
        CoupleMembership.objects.create(couple=self.couple, user=self.user_b, role='partner')
        self.flame = Flame.objects.create(couple=self.couple)

    def test_streak_resets_to_zero_if_one_partner_misses_daily_instant_for_24h(self):
        day1 = date(2026, 5, 1)
        day2 = day1 + timedelta(days=1)
        day3 = day1 + timedelta(days=2)
        day4 = day1 + timedelta(days=3)

        # Jour 1 : les deux envoient leur Instant -> flamme = 1
        with patch('apps.flames.models.get_current_dakar_date', return_value=day1):
            inc_a, streak_a = self.flame.record_instant(self.user_a)
            assert inc_a is False
            assert streak_a == 0

            inc_b, streak_b = self.flame.record_instant(self.user_b)
            assert inc_b is True
            assert streak_b == 1

        # Jour 2 : avant envoi, la flamme est toujours active (= 1)
        with patch('apps.flames.models.get_current_dakar_date', return_value=day2):
            assert self.flame.refresh_streak() == 1
            self.flame.record_instant(self.user_a)
            inc_b, streak_b = self.flame.record_instant(self.user_b)
            assert inc_b is True
            assert streak_b == 2
            assert self.flame.longest_streak == 2

        # Jour 3 : seul user_a fait l'Instant du jour, user_b oublie pendant 24h
        with patch('apps.flames.models.get_current_dakar_date', return_value=day3):
            inc_a, streak_a = self.flame.record_instant(self.user_a)
            assert inc_a is False
            assert streak_a == 2  # Encore en cours pendant la journée 3

        # Jour 4 (24h écoulées sans l'Instant de user_b) : la flamme retombe à 0 !
        with patch('apps.flames.models.get_current_dakar_date', return_value=day4), \
             patch('apps.flames.views.get_current_dakar_date', return_value=day4), \
             patch('apps.flames.serializers.get_current_dakar_date', return_value=day4):
            self.client.force_authenticate(user=self.user_a)

            # Dashboard renvoie 0 et persiste 0 en base
            dash_res = self.client.get(reverse('couple_dashboard'))
            assert dash_res.status_code == status.HTTP_200_OK
            assert dash_res.data['flame']['current_streak'] == 0
            assert dash_res.data['flame']['longest_streak'] == 2
            assert dash_res.data['flame']['is_lit_today'] is False

            self.flame.refresh_from_db()
            assert self.flame.current_streak == 0
            assert self.flame.longest_streak == 2

            # Endpoint /flames/instants/ et /flames/ renvoient aussi 0
            instants_res = self.client.get(reverse('daily_instants'))
            assert instants_res.status_code == status.HTTP_200_OK
            assert instants_res.data['flame']['current_streak'] == 0

            detail_res = self.client.get(reverse('flame_detail'))
            assert detail_res.status_code == status.HTTP_200_OK
            assert detail_res.data['current_streak'] == 0

            # Si les deux refont leur Instant au Jour 4, la série redémarre à 1
            self.flame.record_instant(self.user_a)
            inc_b, streak_b = self.flame.record_instant(self.user_b)
            assert inc_b is True
            assert streak_b == 1
            assert self.flame.longest_streak == 2

    def test_reply_to_instant_appears_directly_in_chat(self):
        instant = DailyInstant.objects.create(
            couple=self.couple,
            sender=self.user_b,
            media_type='image',
            caption='Mon café du matin',
            media_file='instants/test.jpg',
        )

        # Impossible de répondre à son propre Instant
        self.client.force_authenticate(user=self.user_b)
        self_reply = self.client.post(
            reverse('reply_daily_instant', kwargs={'instant_id': instant.id}),
            {'content': 'Test'},
            format='json',
        )
        assert self_reply.status_code == status.HTTP_400_BAD_REQUEST

        # Réponse vide refusée
        self.client.force_authenticate(user=self.user_a)
        empty_reply = self.client.post(
            reverse('reply_daily_instant', kwargs={'instant_id': instant.id}),
            {'content': '   '},
            format='json',
        )
        assert empty_reply.status_code == status.HTTP_400_BAD_REQUEST

        # User A répond à l'Instant de User B
        reply_res = self.client.post(
            reverse('reply_daily_instant', kwargs={'instant_id': instant.id}),
            {'content': 'Trop mignon mon amour ❤️'},
            format='json',
        )
        assert reply_res.status_code == status.HTTP_201_CREATED
        assert reply_res.data['content'] == 'Trop mignon mon amour ❤️'
        assert reply_res.data['reply_to_details']['is_instant'] is True
        assert 'Mon café du matin' in reply_res.data['reply_to_details']['content']

        # La réponse est immédiatement affichée dans la conversation chat
        chat_res = self.client.get(reverse('conversation_messages'))
        assert chat_res.status_code == status.HTTP_200_OK
        assert len(chat_res.data) == 1
        msg = chat_res.data[0]
        assert msg['content'] == 'Trop mignon mon amour ❤️'
        assert msg['reply_to_details']['is_instant'] is True
        assert msg['reply_to_details']['sender_name'] == 'Fatou'
        assert msg['reply_to_details']['media_type'] == 'image'
        assert str(instant.id) in msg['reply_to_details']['media_url']

    def test_unviewed_instant_persists_past_midnight_until_viewed(self):
        day1 = date(2026, 5, 10)
        day2 = day1 + timedelta(days=1)

        # Jour 1 : user_b envoie un Instant avant minuit
        instant = DailyInstant.objects.create(
            couple=self.couple,
            sender=self.user_b,
            instant_date=day1,
            media_type='image',
            caption='Bonne nuit ❤️',
            media_file='instants/night.jpg',
        )

        # Jour 2 (après 00h00) : user_a ne l'a pas encore lu -> l'Instant doit toujours être là et consultable !
        with patch('apps.flames.models.get_current_dakar_date', return_value=day2), \
             patch('apps.flames.views.get_current_dakar_date', return_value=day2):
            self.client.force_authenticate(user=self.user_a)
            res = self.client.get(reverse('daily_instants'))
            assert res.status_code == status.HTTP_200_OK
            assert res.data['partner_unviewed_count'] == 1
            assert res.data['partner_sent_today'] is False
            assert res.data['partner_instant'] is not None
            assert res.data['partner_instant']['id'] == str(instant.id)
            assert res.data['partner_instant']['can_view'] is True

            # Une fois ouvert par user_a, il disparaît de la file non lue
            view_res = self.client.post(reverse('view_daily_instant', kwargs={'instant_id': instant.id}))
            assert view_res.status_code == status.HTTP_200_OK

            res_after = self.client.get(reverse('daily_instants'))
            assert res_after.status_code == status.HTTP_200_OK
            assert res_after.data['partner_unviewed_count'] == 0
            assert res_after.data['partner_instant'] is None

