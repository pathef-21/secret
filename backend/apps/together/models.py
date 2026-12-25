from django.conf import settings
from django.db import models

from apps.couples.models import Couple


class DailyAnswer(models.Model):
    """Réponse d'un partenaire à la question du jour."""
    couple = models.ForeignKey(Couple, on_delete=models.CASCADE, related_name='daily_answers')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='daily_answers')
    date = models.DateField()
    # Copie du texte : les deux voient la même question même si le catalogue change
    question_text = models.TextField()
    answer_text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'date'], name='one_daily_answer_per_day')]


class PeriodLog(models.Model):
    """Règles déclarées par la personne concernée ; elle seule peut les modifier."""
    couple = models.ForeignKey(Couple, on_delete=models.CASCADE, related_name='period_logs')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='period_logs')
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    pain_level = models.PositiveSmallIntegerField(default=0)  # 0 aucune, 1 légère, 2 moyenne, 3 forte
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-start_date', '-created_at']


class DrawingBoard(models.Model):
    """Toile commune du couple."""
    couple = models.OneToOneField(Couple, on_delete=models.CASCADE, related_name='drawing_board')
    strokes = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)
