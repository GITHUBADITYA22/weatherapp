"""
WSGI config for weather_project project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/wsgi/
"""

import os
import logging

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'weather_project.settings')

application = get_wsgi_application()

logger = logging.getLogger(__name__)


def _ensure_ready_for_cloud_boot():
    """Apply pending migrations and seed demo user if absent (useful on Render)."""
    if os.environ.get('AUTO_MIGRATE_ON_BOOT', 'True') != 'True':
        return
    try:
        from django.core.management import call_command
        from django.db import connection

        tables = set(connection.introspection.table_names())
        if 'accounts_userprofile' not in tables or 'accounts_passwordresetcode' not in tables:
            call_command('migrate', interactive=False, verbosity=0)

        from django.contrib.auth.models import User
        if not User.objects.filter(username='rahul_sharma').exists():
            from seed_data import seed
            seed(if_missing_only=True)
    except Exception as exc:
        logger.warning("WSGI startup DB bootstrap skipped: %s", exc)


_ensure_ready_for_cloud_boot()
