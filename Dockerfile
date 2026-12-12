# 98138.world web app: serves a site built locally (scripts/deploy.sh; docs/deploy.md).
# The site output (web/site-output: maps, previews, PDFs, manifest.json) is built on the owner's
# machine with the CLI library and copied in as is; this image only installs the small service
# (FastAPI/uvicorn, no NumPy/SciPy/scikit-image/ReportLab) and checks the output before it ships.
# To build everything from the pinned sources instead, use Dockerfile.from-source.
# Not affiliated with or endorsed by The LEGO Group.
ARG PYTHON_IMAGE=python:3.11.18-slim-bookworm
FROM ${PYTHON_IMAGE}
ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WEB98138_SITE_DIR=/site

COPY web/requirements.txt /tmp/requirements.txt
RUN pip install --require-hashes -r /tmp/requirements.txt && rm /tmp/requirements.txt
COPY web/pyproject.toml web/README.md /tmp/web/
COPY web/src /tmp/web/src
RUN pip install --no-deps /tmp/web && rm -rf /tmp/web \
 && useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin app

COPY web/site-output /site
# the same start-up check the service runs: every file the manifest lists, present and sized
RUN python -c "from web98138.catalog import Catalog; Catalog.load('/site')"

USER 10001
EXPOSE 8080
CMD ["uvicorn", "web98138.app:app", "--host", "0.0.0.0", "--port", "8080", \
     "--proxy-headers", "--forwarded-allow-ips", "*", "--no-server-header", "--no-access-log"]
