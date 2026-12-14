# 1) React arayüzünü derle
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2) Python servisini çalıştır
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    IOC_HOST=0.0.0.0 \
    IOC_DATABASE_PATH=/data/workspace.db
WORKDIR /app
COPY requirements.txt requirements-web.txt ./
RUN pip install --no-cache-dir -r requirements-web.txt
COPY modules/ modules/
COPY services/ services/
COPY storage/ storage/
COPY utils/ utils/
COPY web/ web/
COPY run.py ./
COPY --from=frontend /app/frontend/dist frontend/dist
RUN useradd --create-home --uid 10001 ioc && mkdir /data && chown ioc /data
USER ioc
VOLUME ["/data"]
EXPOSE 8000
CMD ["python", "run.py"]
