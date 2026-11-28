from django.core.management.base import BaseCommand
from apps.games.models import GameQuestion
from ._questions_part1 import QUESTIONS_PART_1
from ._questions_part2 import QUESTIONS_PART_2

# Catalogue complet (600+ questions : 50+ par jeu sur les 12 jeux Man Ak Bae ❤️)
QUESTIONS_DATA = QUESTIONS_PART_1 + QUESTIONS_PART_2


class Command(BaseCommand):
    help = 'Peuple la base de données avec 600+ questions Man Ak Bae (50+ par jeu)'

    def handle(self, *args, **options):
        desired = {(item['game_type'], item['question_text']): item for item in QUESTIONS_DATA}

        existing_map = {
            (q.game_type, q.question_text): q
            for q in GameQuestion.objects.all()
        }

        to_create = []
        to_update = []
        deactivated = 0

        # Désactiver les anciennes questions hors catalogue sans casser l'historique des réponses
        for key, q in existing_map.items():
            if key not in desired:
                if q.is_active:
                    q.is_active = False
                    to_update.append(q)
                    deactivated += 1

        # Créer ou réactiver toutes les questions du catalogue
        for key, item in desired.items():
            if key not in existing_map:
                to_create.append(
                    GameQuestion(
                        game_type=item['game_type'],
                        category=item['category'],
                        question_text=item['question_text'],
                        options=item['options'],
                        is_active=True,
                    )
                )
            else:
                q = existing_map[key]
                if (
                    not q.is_active
                    or q.category != item['category']
                    or q.options != item['options']
                ):
                    q.is_active = True
                    q.category = item['category']
                    q.options = item['options']
                    to_update.append(q)

        if to_create:
            GameQuestion.objects.bulk_create(to_create, batch_size=200)
        if to_update:
            GameQuestion.objects.bulk_update(to_update, ['is_active', 'category', 'options'], batch_size=200)

        self.stdout.write(
            self.style.SUCCESS(
                f'Catalogue prêt : {len(to_create)} créées, {len(to_update)} mises à jour, '
                f'{deactivated} anciennes désactivées (total actif : {len(desired)}).'
            )
        )
