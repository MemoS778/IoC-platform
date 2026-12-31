"""Only for browser acceptance tests: isolated database and clearly labelled fixtures."""
from pathlib import Path
import tempfile

import uvicorn

from services import demo
import web.api


if __name__ == '__main__':
    demo.install()
    with tempfile.TemporaryDirectory(prefix='ioc-browser-') as directory:
        uvicorn.run(web.api.create_app(Path(directory) / 'test.db'), host='127.0.0.1', port=8000)
