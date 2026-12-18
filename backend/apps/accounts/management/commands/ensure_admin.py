import os
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model

User = get_user_model()


class Command(BaseCommand):
    help = 'Crée automatiquement le compte administrateur Man Ak Bae si inexistant'

    def handle(self, *args, **options):
        email = os.getenv('ADMIN_EMAIL', 'admin@manakbae.com').strip().lower()
        username = os.getenv('ADMIN_USERNAME', 'admin_manakbae').strip()
        password = os.getenv('ADMIN_PASSWORD', '')

        user = User.objects.filter(email=email).first()
        if user:
            changed = []
            if not user.is_staff or not user.is_superuser:
                user.is_staff = True
                user.is_superuser = True
                changed += ['is_staff', 'is_superuser']
            if password and not user.check_password(password):
                # Keep the admin password in sync with the ADMIN_PASSWORD environment variable
                user.set_password(password)
                changed.append('password')
            if changed:
                user.save(update_fields=changed)
            self.stdout.write(self.style.SUCCESS(f'Compte admin déjà présent : {email}'))
            return

        if not password:
            self.stdout.write(self.style.WARNING('ADMIN_PASSWORD non défini : création du compte admin ignorée.'))
            return

        user = User.objects.create_superuser(
            username=username,
            email=email,
            password=password,
            first_name='Admin',
            last_name='Man Ak Bae',
        )
        if hasattr(user, 'profile'):
            user.profile.nickname = 'Admin ❤️'
            user.profile.save(update_fields=['nickname'])
        self.stdout.write(self.style.SUCCESS(f'Compte admin créé avec succès : {email}'))
