from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

User = get_user_model()


@pytest.mark.django_db
def test_chat_wallpaper_is_shared_by_the_couple(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    a = User.objects.create_user(username='wa', email='wa@example.com', password='Password123!')
    b = User.objects.create_user(username='wb', email='wb@example.com', password='Password123!')
    ca, cb = APIClient(), APIClient()
    ca.force_authenticate(user=a)
    cb.force_authenticate(user=b)
    code = ca.post(reverse('couple_create'), {'name': 'Duo'}).data['invitation_code']
    cb.post(reverse('couple_join'), {'code': code})

    bad = SimpleUploadedFile('x.jpg', b'not an image', content_type='image/jpeg')
    assert ca.post('/api/couples/wallpaper/', {'image': bad}, format='multipart').status_code == 400

    buf = BytesIO()
    Image.new('RGB', (3000, 2000), 'pink').save(buf, 'PNG')
    photo = SimpleUploadedFile('p.png', buf.getvalue(), content_type='image/png')
    res = ca.post('/api/couples/wallpaper/', {'image': photo}, format='multipart')
    assert res.status_code == 200
    url = res.data['chat_wallpaper']
    assert cb.get('/api/couples/me/').data['chat_wallpaper'] == url

    # servi depuis la base même si le disque du serveur a été effacé
    for f in tmp_path.rglob('*.jpg'):
        f.unlink()
    served = APIClient().get(url)
    assert served.status_code == 200
    assert Image.open(BytesIO(served.content)).size == (1600, 1067)

    assert cb.delete('/api/couples/wallpaper/').status_code == 204
    assert ca.get('/api/couples/me/').data['chat_wallpaper'] is None
