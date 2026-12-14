from concurrent.futures import ThreadPoolExecutor
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import permissions, status
from accounts.models import UserProfile, FavoriteCity
from .services import fetch_weather_data, geocode_city, reverse_geocode_coords


def _build_weather_response(request):
    lat = request.query_params.get('lat')
    lon = request.query_params.get('lon')
    city_name = request.query_params.get('city')

    try:
        profile = request.user.profile
        units = request.query_params.get('units', profile.units)
        default_city = profile.default_city
    except Exception:
        units = request.query_params.get('units', 'metric')
        default_city = 'Delhi'

    if not lat or not lon:
        target_city = city_name or default_city
        geo_results = geocode_city(target_city)
        if geo_results:
            first = geo_results[0]
            lat = first['lat']
            lon = first['lon']
            resolved_city = first['name']
        else:
            lat = 28.6139
            lon = 77.2090
            resolved_city = target_city or 'Delhi'
    else:
        try:
            lat = float(lat)
            lon = float(lon)
        except ValueError:
            return Response({'error': 'Invalid lat or lon coordinates.'}, status=status.HTTP_400_BAD_REQUEST)
        resolved_city = city_name.strip() if city_name and city_name.strip() else reverse_geocode_coords(lat, lon)

    weather_data = fetch_weather_data(lat, lon, units=units)
    return Response({
        'city': resolved_city,
        'lat': lat,
        'lon': lon,
        'units': units,
        **weather_data
    }, status=status.HTTP_200_OK)


class WeatherView(APIView):
    """
    GET /api/weather/?lat=..&lon=.. or ?city=..
    Returns current weather of the default city or specified coordinates.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return _build_weather_response(request)


class ForecastView(APIView):
    """
    GET /api/forecast/?lat=..&lon=.. or ?city=..
    Returns detailed forecast including hourly strip and 5-day daily forecast.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return _build_weather_response(request)


class CitySearchView(APIView):
    """
    GET /api/search/?q={query}
    Returns geocoding results for city search.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        query = request.query_params.get('q', '').strip()
        if not query:
            return Response([], status=status.HTTP_200_OK)

        results = geocode_city(query)
        return Response(results, status=status.HTTP_200_OK)


class FavoritesWeatherSummaryView(APIView):
    """
    GET /api/weather/favorites/
    Returns each favorite city with its live weather and temperature
    specifically tailored for Home Screen's 'Favorite cities' list.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        try:
            profile = request.user.profile
            units = profile.units
        except Exception:
            units = 'metric'

        favorites = list(FavoriteCity.objects.filter(user=request.user))
        if not favorites:
            return Response([], status=status.HTTP_200_OK)

        def _fetch_summary(fav):
            w = fetch_weather_data(fav.lat, fav.lon, units=units)
            return {
                'id': fav.id,
                'name': fav.name,
                'lat': fav.lat,
                'lon': fav.lon,
                'temperature': w.get('temperature'),
                'temperature_unit': w.get('temperature_unit', '°C'),
                'condition': w.get('condition', 'Clear'),
                'condition_code': w.get('condition_code', 0),
            }

        if len(favorites) == 1:
            results = [_fetch_summary(favorites[0])]
        else:
            with ThreadPoolExecutor(max_workers=min(5, len(favorites))) as executor:
                results = list(executor.map(_fetch_summary, favorites))
        return Response(results, status=status.HTTP_200_OK)
