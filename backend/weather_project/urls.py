from django.contrib import admin
from django.http import JsonResponse
from django.urls import path, include
from rest_framework_simplejwt.views import TokenRefreshView


def health_check(_request):
    return JsonResponse({'status': 'ok', 'service': 'WeatherApp Backend API'})


urlpatterns = [
    path('', health_check, name='root-health'),
    path('api/health/', health_check, name='api-health'),
    path('admin/', admin.site.urls),
    # Accounts: /api/register/, /api/login/, /api/profile/, /api/cities/
    path('api/', include('accounts.urls')),
    # Weather: /api/weather/, /api/weather/favorites/, /api/forecast/, /api/search/
    path('api/', include('weather.urls')),
    # JWT Refresh endpoint (SRS Section 8)
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
]
