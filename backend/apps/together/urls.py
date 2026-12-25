from django.urls import path

from .views import DailyQuestionView, DrawingView, PeriodView

urlpatterns = [
    path('daily-question/', DailyQuestionView.as_view(), name='daily_question'),
    path('period/', PeriodView.as_view(), name='period'),
    path('drawing/', DrawingView.as_view(), name='drawing'),
]
