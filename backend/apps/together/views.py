import logging
import re
import uuid
from datetime import timedelta

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.couples.permissions import IsCoupleMember
from apps.games.models import GameQuestion, GameType
from apps.notifications_app.services import send_push_notification

from .models import DailyAnswer, DrawingBoard, PeriodLog

logger = logging.getLogger(__name__)


def _couple(request):
    return request.user.couple_membership.couple


def _name(user):
    profile = getattr(user, 'profile', None)
    return (profile and profile.nickname) or user.first_name or user.username


def _error(detail, code=status.HTTP_400_BAD_REQUEST):
    return Response({'detail': detail}, status=code)


def _notify(user, title, body):
    if not user:
        return
    try:
        send_push_notification(user=user, title=title, body=body, notification_type='couple')
    except Exception:
        logger.exception('Together notification failed')


# ---------- Question du jour ----------

FALLBACK_QUESTION = 'Qu’est-ce qui t’a fait sourire en pensant à nous aujourd’hui ?'
MAX_ANSWER_LENGTH = 1000


def _question_for(couple, day):
    answered = DailyAnswer.objects.filter(couple=couple, date=day).first()
    if answered:
        return answered.question_text
    pool = list(
        GameQuestion.objects.filter(game_type=GameType.DEEP_QUESTIONS, is_active=True)
        .order_by('question_text')
        .values_list('question_text', flat=True)
    )
    return pool[day.toordinal() % len(pool)] if pool else FALLBACK_QUESTION


def _daily_payload(request, day):
    couple = _couple(request)
    answers = {a.user_id: a for a in DailyAnswer.objects.filter(couple=couple, date=day)}
    mine = answers.pop(request.user.id, None)
    theirs = next(iter(answers.values()), None)
    return {
        'date': day.isoformat(),
        'question': _question_for(couple, day),
        'my_answer': mine.answer_text if mine else None,
        'partner_answered': theirs is not None,
        # La réponse de l'autre ne sort du serveur qu'après la mienne
        'partner_answer': theirs.answer_text if mine and theirs else None,
    }


class DailyQuestionView(APIView):
    permission_classes = (IsCoupleMember,)

    def get(self, request):
        today = timezone.localdate()
        data = _daily_payload(request, today)
        yesterday = _daily_payload(request, today - timedelta(days=1))
        data['previous'] = yesterday if yesterday['partner_answer'] else None
        return Response(data)

    def post(self, request):
        answer = str(request.data.get('answer') or '').strip()[:MAX_ANSWER_LENGTH]
        if not answer:
            return _error('Écris ta réponse.')
        couple = _couple(request)
        today = timezone.localdate()
        _, created = DailyAnswer.objects.get_or_create(
            user=request.user,
            date=today,
            defaults={'couple': couple, 'question_text': _question_for(couple, today), 'answer_text': answer},
        )
        if not created:
            return _error('Tu as déjà répondu aujourd’hui.')
        _notify(
            couple.get_partner_of(request.user),
            f'💬 {_name(request.user)}',
            'A répondu à la question du jour. À toi !',
        )
        return Response(_daily_payload(request, today), status=status.HTTP_201_CREATED)


# ---------- Règles ----------

MAX_PERIOD_DAYS = 10
DEFAULT_CYCLE_DAYS = 28


def _close_stale(couple):
    """Une période jamais terminée se ferme seule, pour ne pas rester affichée des semaines."""
    limit = timezone.localdate() - timedelta(days=MAX_PERIOD_DAYS)
    for log in PeriodLog.objects.filter(couple=couple, end_date__isnull=True, start_date__lte=limit):
        log.end_date = log.start_date + timedelta(days=MAX_PERIOD_DAYS - 1)
        log.save(update_fields=['end_date'])


def _next_expected(logs):
    starts = [log.start_date for log in logs[:7]]
    gaps = [(a - b).days for a, b in zip(starts, starts[1:])]
    gaps = [g for g in gaps if 15 <= g <= 60]
    cycle = round(sum(gaps) / len(gaps)) if gaps else DEFAULT_CYCLE_DAYS
    return starts[0] + timedelta(days=cycle)


def _period_summary(user, logs):
    today = timezone.localdate()
    current = next((log for log in logs if log.end_date is None), None)
    next_date = _next_expected(logs) if logs and not current else None
    return {
        'name': _name(user),
        'tracks': user.profile.tracks_period,
        'has_history': bool(logs),
        'active': current is not None,
        'day': (today - current.start_date).days + 1 if current else None,
        'pain_level': current.pain_level if current else 0,
        'next_expected': next_date.isoformat() if next_date else None,
        'days_until_next': (next_date - today).days if next_date else None,
    }


def _period_payload(request):
    couple = _couple(request)
    _close_stale(couple)
    partner = couple.get_partner_of(request.user)

    def summary(user):
        return _period_summary(user, list(PeriodLog.objects.filter(couple=couple, user=user)))

    return {'me': summary(request.user), 'partner': summary(partner) if partner else None}


def _pain(value):
    return value if isinstance(value, int) and 0 <= value <= 3 else None


class PeriodView(APIView):
    permission_classes = (IsCoupleMember,)

    def get(self, request):
        return Response(_period_payload(request))

    def put(self, request):
        """Activer ou non le suivi de mes règles."""
        tracks = request.data.get('tracks')
        if not isinstance(tracks, bool):
            return _error('Valeur invalide.')
        profile = request.user.profile
        profile.tracks_period = tracks
        profile.save(update_fields=['tracks_period'])
        return Response(_period_payload(request))

    def post(self, request):
        """Déclarer le début des règles (aujourd'hui, ou il y a quelques jours)."""
        couple = _couple(request)
        _close_stale(couple)
        days_ago = request.data.get('days_ago', 0)
        pain = _pain(request.data.get('pain_level', 0))
        if not isinstance(days_ago, int) or not 0 <= days_ago < MAX_PERIOD_DAYS or pain is None:
            return _error('Valeur invalide.')
        if PeriodLog.objects.filter(couple=couple, user=request.user, end_date__isnull=True).exists():
            return _error('Tes règles sont déjà déclarées.')
        PeriodLog.objects.create(
            couple=couple,
            user=request.user,
            start_date=timezone.localdate() - timedelta(days=days_ago),
            pain_level=pain,
        )
        _notify(
            couple.get_partner_of(request.user),
            f'🌸 {_name(request.user)}',
            'Ses règles ont commencé. Prends soin d’elle.',
        )
        return Response(_period_payload(request), status=status.HTTP_201_CREATED)

    def patch(self, request):
        """Mettre à jour la douleur ou terminer la période en cours."""
        couple = _couple(request)
        log = PeriodLog.objects.filter(couple=couple, user=request.user, end_date__isnull=True).first()
        if not log:
            return _error('Aucune période en cours.', status.HTTP_404_NOT_FOUND)
        if request.data.get('ended') is True:
            log.end_date = timezone.localdate()
            log.save(update_fields=['end_date'])
        else:
            pain = _pain(request.data.get('pain_level'))
            if pain is None:
                return _error('Valeur invalide.')
            worse = pain == 3 and log.pain_level != 3
            log.pain_level = pain
            log.save(update_fields=['pain_level'])
            if worse:
                _notify(
                    couple.get_partner_of(request.user),
                    f'🌸 {_name(request.user)}',
                    'A très mal. Un petit mot lui ferait du bien.',
                )
        return Response(_period_payload(request))

    def delete(self, request):
        """Annuler une déclaration faite par erreur."""
        PeriodLog.objects.filter(couple=_couple(request), user=request.user, end_date__isnull=True).delete()
        return Response(_period_payload(request))


# ---------- Dessin à deux ----------

MAX_STROKES = 600
MAX_POINTS = 800
COLOR_RE = re.compile(r'^#[0-9A-Fa-f]{6}$')


def _broadcast(couple, payload):
    try:
        async_to_sync(get_channel_layer().group_send)(
            f'chat_couple_{couple.id}', {'type': 'drawing_event', 'payload': payload}
        )
    except Exception:
        # Le direct est un bonus : le trait est déjà enregistré
        logger.exception('Drawing broadcast failed')


def _clean_stroke(data, user_id):
    color, width, points = data.get('color'), data.get('width'), data.get('points')
    if not isinstance(color, str) or not COLOR_RE.match(color):
        return None
    if not isinstance(width, int) or not 1 <= width <= 60:
        return None
    if not isinstance(points, list) or not 1 <= len(points) <= MAX_POINTS:
        return None
    for point in points:
        if not (isinstance(point, list) and len(point) == 2
                and all(isinstance(v, int) and v >= 0 for v in point)
                and point[0] <= 1000 and point[1] <= 1300):
            return None
    stroke_id = str(data.get('id') or '')
    if not re.match(r'^[\w-]{1,40}$', stroke_id):
        stroke_id = uuid.uuid4().hex
    return {'id': stroke_id, 'user': user_id, 'color': color, 'width': width, 'points': points}


class DrawingView(APIView):
    permission_classes = (IsCoupleMember,)

    def get(self, request):
        board = DrawingBoard.objects.filter(couple=_couple(request)).first()
        return Response({'strokes': board.strokes if board else []})

    def post(self, request):
        stroke = _clean_stroke(request.data, request.user.id)
        if not stroke:
            return _error('Trait invalide.')
        couple = _couple(request)
        with transaction.atomic():
            DrawingBoard.objects.get_or_create(couple=couple)
            board = DrawingBoard.objects.select_for_update().get(couple=couple)
            # Prévenir l'autre au début d'un dessin, pas à chaque trait
            quiet = not board.strokes or timezone.now() - board.updated_at > timedelta(minutes=30)
            board.strokes = (board.strokes + [stroke])[-MAX_STROKES:]
            board.save()
        _broadcast(couple, {'action': 'stroke', 'stroke': stroke})
        if quiet:
            _notify(couple.get_partner_of(request.user), f'🎨 {_name(request.user)}', 'Dessine pour toi.')
        return Response(stroke, status=status.HTTP_201_CREATED)

    def delete(self, request):
        """?mine=last retire mon dernier trait ; sans paramètre, efface toute la toile."""
        couple = _couple(request)
        undo = request.query_params.get('mine') == 'last'
        removed = None
        with transaction.atomic():
            board = DrawingBoard.objects.select_for_update().filter(couple=couple).first()
            if board and undo:
                for index in range(len(board.strokes) - 1, -1, -1):
                    if board.strokes[index]['user'] == request.user.id:
                        removed = board.strokes.pop(index)['id']
                        board.save()
                        break
            elif board:
                board.strokes = []
                board.save()
        if removed:
            _broadcast(couple, {'action': 'remove', 'id': removed})
        elif not undo:
            _broadcast(couple, {'action': 'clear'})
        return Response(status=status.HTTP_204_NO_CONTENT)
