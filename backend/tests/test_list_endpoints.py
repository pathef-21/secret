import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient

User = get_user_model()


@pytest.mark.django_db
def test_sessions_and_memories_lists_work_for_a_couple():
    a = User.objects.create_user(username='la', email='la@example.com', password='Password123!')
    b = User.objects.create_user(username='lb', email='lb@example.com', password='Password123!')
    client = APIClient()
    client.force_authenticate(user=a)
    code = client.post(reverse('couple_create'), {'name': 'Duo'}).data['invitation_code']
    client.force_authenticate(user=b)
    client.post(reverse('couple_join'), {'code': code})

    client.force_authenticate(user=a)
    assert client.post('/api/games/sessions/', {'game_type': 'truth_or_dare'}).status_code == 201
    res = client.get('/api/games/sessions/')
    assert res.status_code == 200
    assert res.data[0]['answers'] == []
    assert client.get('/api/memories/items/').status_code == 200
    assert client.get('/api/memories/albums/').status_code == 200
    assert client.get('/api/chat/messages/').status_code == 200


@pytest.mark.django_db
def test_register_and_login_ignore_stale_token():
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION='Bearer this.is.a.stale.token')
    payload = {
        'username': 'stale1', 'email': 'stale1@example.com',
        'password': 'Str0ng!Pass2026', 'password_confirm': 'Str0ng!Pass2026',
    }
    assert client.post('/api/auth/register/', payload).status_code == 201
    res = client.post('/api/auth/login/', {'email': 'stale1@example.com', 'username': 'stale1', 'password': 'Str0ng!Pass2026'})
    assert res.status_code == 200
