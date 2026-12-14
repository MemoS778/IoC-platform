"""Intelligence Workspace: python run.py

IOC_HOST / IOC_PORT ortam değişkenleriyle dinleme adresi değiştirilebilir.
Varsayılan yalnızca yerel makinedir (127.0.0.1:8000).
"""
import os

import uvicorn

from modules.free_sources import feed_cache
from web.api import create_app

if __name__ == '__main__':
    feed_cache.warm()  # Tehdit listelerini arka planda indir.
    uvicorn.run(create_app(), host=os.environ.get('IOC_HOST', '127.0.0.1'),
                port=int(os.environ.get('IOC_PORT', '8000')), log_level='info')
