import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

User = get_user_model()


@pytest.fixture
def duo(db):
    a = User.objects.create_user(username='ta', email='ta@example.com', password='Password123!')
    b = User.objects.create_user(username='tb', email='tb@example.com', password='Password123!')
    ca, cb = APIClient(), APIClient()
    ca.force_authenticate(user=a)
    cb.force_authenticate(user=b)
    code = ca.post(reverse('couple_create'), {'name': 'Duo'}).data['invitation_code']
    cb.post(reverse('couple_join'), {'code': code})
    # Recharger pour ne pas garder l'appartenance en cache
    ca.force_authenticate(user=User.objects.get(pk=a.pk))
    cb.force_authenticate(user=User.objects.get(pk=b.pk))
    return ca, cb


def test_daily_answer_stays_hidden_until_both_answered(duo):
    ca, cb = duo
    url = '/api/together/daily-question/'
    assert ca.post(url, {'answer': 'Toi'}, format='json').status_code == 201
    seen = cb.get(url).data
    assert seen['partner_answered'] is True and seen['partner_answer'] is None
    assert seen['question'] == ca.get(url).data['question']
    assert cb.post(url, {'answer': 'Nous'}, format='json').data['partner_answer'] == 'Toi'
    assert ca.get(url).data['partner_answer'] == 'Nous'
    assert ca.post(url, {'answer': 'encore'}, format='json').status_code == 400


def test_period_is_shared_but_only_its_owner_can_change_it(duo):
    she, he = duo
    url = '/api/together/period/'
    assert she.get(url).data['me']['tracks'] is False
    assert she.put(url, {'tracks': True}, format='json').data['me']['tracks'] is True
    assert he.get(url).data['me']['tracks'] is False
    assert she.post(url, {'days_ago': 1, 'pain_level': 2}, format='json').status_code == 201
    partner = he.get(url).data['partner']
    assert (partner['active'], partner['day'], partner['pain_level']) == (True, 2, 2)
    assert he.patch(url, {'ended': True}, format='json').status_code == 404
    he.delete(url)
    assert she.get(url).data['me']['active'] is True
    done = she.patch(url, {'ended': True}, format='json').data['me']
    assert done['active'] is False and done['days_until_next'] == 27
    assert she.post(url, {'days_ago': 99}, format='json').status_code == 400


def test_drawing_is_shared_and_undo_only_removes_my_stroke(duo):
    ca, cb = duo
    url = '/api/together/drawing/'
    stroke = {'id': 's1', 'color': '#F2A7C6', 'width': 8, 'points': [[1, 2], [3, 4]]}
    assert ca.post(url, stroke, format='json').status_code == 201
    assert cb.post(url, {**stroke, 'id': 's2'}, format='json').status_code == 201
    assert ca.post(url, {**stroke, 'points': [[5000, 1]]}, format='json').status_code == 400
    ca.delete(url + '?mine=last')
    assert [s['id'] for s in cb.get(url).data['strokes']] == ['s2']
    cb.delete(url)
    assert ca.get(url).data['strokes'] == []
