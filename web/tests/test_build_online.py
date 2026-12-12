"""Online build instructions and gift pages (feature 019)."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

DISCLAIMER = "Not affiliated with or endorsed by The LEGO Group."
STATIC = Path(__file__).resolve().parents[1] / "src" / "web98138" / "static"
NODE = shutil.which("node")


def _scripts(html):
    return re.findall(r'<script src="/static/([a-z]+\.js)\?v=[^"]+" defer></script>', html)


@pytest.mark.parametrize("path,kit", [("/maps/ocean-sst/A/build", True), ("/maps/official-31203/D/build", True),
                                      ("/maps/ocean-sst/winkel-tripel/build", False)])
def test_build_page(client, path, kit):
    r = client.get(path)
    assert r.status_code == 200
    html = r.text
    assert DISCLAIMER in html and html.count("<h1") == 1
    assert _scripts(html) == ["build.js"]
    assert len(re.findall(r"<script\b", html)) == 1          # no inline script (CSP)
    assert 'style="' not in html                              # no inline style (CSP)
    m, c = path.split("/")[2:4]
    assert f'data-cells="/maps/{m}/{c}/cells.json"' in html
    assert ('data-kit-cells="/maps/official-31203/' + c + '/cells.json"' in html) == kit
    assert "<noscript>" in html and "download/sheets-letter" in html
    assert client.get(f"/maps/{m}/{c}/cells.json").status_code == 200


@pytest.mark.parametrize("path", ["/maps/nope/A/build", "/maps/ocean-sst/Z/build", "/maps/ocean-sst/stickers/build"])
def test_build_page_unknown(client, path):
    assert client.get(path).status_code == 404


@pytest.mark.parametrize("path", ["/maps/ocean-sst/B", "/maps/official-31203/E", "/maps/ocean-sst/winkel-tripel"])
def test_map_page_links_to_builder(client, path):
    import kit_golden

    m, c = path.split("/")[2:4]
    html = client.get(path).text
    assert len(kit_golden.build_link(m, c).findall(html)) == 1


def test_gift_page(client):
    r = client.get("/beth")
    assert r.status_code == 200
    html = r.text
    assert "Happy birthday, Beth!" in html and DISCLAIMER in html
    assert 'name="robots" content="noindex"' in html and r.headers["x-robots-tag"] == "noindex"
    assert sorted(_scripts(html)) == ["birthday.js", "build.js"]
    assert 'data-start="used"' in html and 'data-mode="find"' in html
    assert 'data-kit-cells="/maps/official-31203/A/cells.json"' in html
    assert 'src="/maps/ocean-sst/A/preview.png"' in html
    assert 'style="' not in html


def test_static_scripts_served(client):
    for name in ("build.js", "birthday.js"):
        r = client.get(f"/static/{name}")
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/javascript")


HARNESS = r"""
const B = require(process.argv[2]);
const fs = require('fs');
const data = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const kit = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
const layout = JSON.parse(fs.readFileSync(process.argv[5], 'utf8'));
const keys = B.cellKeys(data), start = B.kitStart(kit), sq = B.squares(data);
const want = new Array(data.width * data.height);
for (const p of layout.positions) want[p.y * data.width + p.x] = p.color_id;
const cover = new Array(data.width * data.height).fill(0);
sq.forEach(s => B.squareCells(data, s).forEach(i => cover[i]++));
let total = 0, have = 0, land = 0, shadow = 0;
sq.forEach(s => { const r = B.squareSummary(data, keys, s, start);
  r.colors.forEach(c => { total += c.total; have += c.have; }); land += r.land; shadow += r.shadow; });
console.log(JSON.stringify({
  defaultEqualsLayout: keys.every((k, i) => k === want[i]),
  squares: sq.length, first: sq[0].label, second: sq[1].label, last: sq[sq.length - 1].label,
  everyCellOnce: cover.every(n => n === 1),
  total, have, land, shadow,
  kitLand: start.filter(s => s && s.part === '6141').length,
  kitShadow: start.filter(s => s && s.part === '98138').length,
  kitLabelD: B.kitLabel('EFGHABCD', {x: 0, y: 2}), kitLabelNone: B.kitLabel('', {x: 1, y: 0}),
  status: [B.studStatus('98138', 'a', null), B.studStatus('98138', 'a', {part: '98138', key: 'a'}),
           B.studStatus('98138', 'b', {part: '98138', key: 'a'})],
  done: [B.parseDone('["A1",2,"B3"]'), B.parseDone('nope'), B.parseDone(null)],
}));
"""


@pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
@pytest.mark.parametrize("map_id,c", [("ocean-sst", "A"), ("official-31203", "D"), ("ocean-sst", "winkel-tripel")])
def test_build_script_with_node(site_dir, tmp_path, map_id, c):
    h = tmp_path / "harness.js"
    h.write_text(HARNESS, encoding="utf-8")
    d = site_dir / "maps" / map_id / c
    kit = site_dir / "maps" / "official-31203" / ("A" if c == "winkel-tripel" else c) / "cells.json"
    r = subprocess.run([NODE, str(h), str(STATIC / "build.js"), str(d / "cells.json"), str(kit),
                        str(d / "layout.json")], capture_output=True, text=True, check=True)
    out = json.loads(r.stdout)
    assert out["defaultEqualsLayout"]
    assert out["squares"] == 40 and out["everyCellOnce"] and out["total"] == 10240
    assert (out["first"], out["second"], out["last"]) == ("A1", "A2", "H5")   # build-sheet order
    assert out["kitLand"] == 3062 and out["kitShadow"] == 392
    assert out["land"] + out["shadow"] == 3062 + 392
    if map_id == "official-31203":
        assert out["have"] == 3062 + 392            # the design itself: every kit piece stays
    if c == "A" and map_id == "ocean-sst":
        assert 3062 <= out["have"] < 3062 + 392 + 1  # land stays, the shadow almost all
    assert out["kitLabelD"] == "E3" and out["kitLabelNone"] == "B1"
    assert out["status"] == ["place", "have", "swap"]
    assert out["done"] == [["A1", "B3"], [], []]


@pytest.mark.parametrize("path", ["/", "/about", "/beth", "/maps/ocean-sst/A/build"])
def test_footer_credits_the_maker(client, path):
    import kit_golden

    assert kit_golden.CREDIT in client.get(path).text
