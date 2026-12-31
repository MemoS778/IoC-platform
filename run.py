"""Intelligence Workspace: python run.py [--demo]

IOC_HOST / IOC_PORT ortam değişkenleriyle dinleme adresi değiştirilebilir.
Varsayılan yalnızca yerel makinedir (127.0.0.1:8000).

--demo (veya IOC_DEMO=1): İnternet gerektirmeyen sunum modu. Kaynaklara istek
atılmaz; yanıtlar DEMO etiketli kurgusal veridir ve geçici veritabanına yazılır.
"""
import os
from pathlib import Path
import sys
import tempfile

import uvicorn

from modules.free_sources import feed_cache
import web.api


def main():
    host = os.environ.get('IOC_HOST', '127.0.0.1')
    port = int(os.environ.get('IOC_PORT', '8000'))
    if '--demo' in sys.argv[1:] or os.environ.get('IOC_DEMO') == '1':
        from services import demo
        demo.install()
        with tempfile.TemporaryDirectory(prefix='ioc-demo-') as directory:
            print('DEMO modu: canlı kaynaklara istek atılmaz, veriler kurgusaldır.', flush=True)
            uvicorn.run(web.api.create_app(Path(directory) / 'demo.db'), host=host, port=port, log_level='info')
        return
    feed_cache.warm()  # Tehdit listelerini arka planda indir.
    uvicorn.run(web.api.create_app(), host=host, port=port, log_level='info')


if __name__ == '__main__':
    main()
