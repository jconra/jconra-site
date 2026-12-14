# THE LEGISLATORS. Makes legislators.json beside this one, and a small portrait of each member in legislators/:
# the 147 members of Washington's Legislature sitting now (2025-2026: one senator and two representatives for each
# of the 49 legislative districts, legislative.py), with their party, their seat, their Olympia office, phone and
# email, their page on the Legislature's site and a photo; and the counties each district covers.
#
# Sources, all the Washington State Legislature's (leg.wa.gov):
#   The legislators by district and county: the Legislature's own list of who holds each seat now, with each House
#     member's position (1 or 2), each member's page and the counties of each district ("(P)": in part).
#     https://leg.wa.gov/legislators/?activeView=DistrictsAndCounties
#   The sponsor service (the Legislature's web services): every member who has sat in the 2025-26 biennium, with
#     their phone and email. It also lists members who have since left (154 rows), so it is only read for the
#     contact details of the members the list above seats.
#     https://wslwebservices.leg.wa.gov/SponsorService.asmx/GetSponsors?biennium=2025-26
#   Each member's page (from the list): the Olympia office's address, the office phone, the Legislature's contact
#     form, and the portrait, https://leg.wa.gov/memberphoto/<member id>.jpg (900 x 1200).
#
# WHO HOLDS A SEAT is the list's answer: it names exactly one senator and two representatives (positions 1 and 2) in
# every district, and is checked to. (On 2 December 2026 the sponsor service still listed five who have left: Chris
# Kilduff, Tana Senn, Skyler Rude, Joe Nguyen and Bill Ramos.) A member who took a seat after the sponsor service's
# list was made (that day, Colin Hastings in the 16th) has no email there: the file leaves it out and gives the
# contact form, never a guessed address; nor had the Legislature put up his portrait yet.
#
# A member: { district, chamber ('senate' | 'house'), position (1 | 2, the House only), name, party ('D' | 'R'),
# photo (the portrait's path under wa/data/), email, phone, office (the Olympia address, lines joined by ', '),
# web (the member's page), contact (the Legislature's contact form for them), id (the Legislature's member id) }.
# A district: { district, counties: ['King (part)', 'Snohomish (part)'] }.
#
# Portraits: each is cut to PHOTO's shape from the top (the face is in the upper part of every portrait), made
# PHOTO.h pixels tall and saved as JPEG at PHOTO.quality, named <member id>.<the first ten hex digits of the file's
# SHA-256>.jpg, so a new portrait is a new name; portraits no longer named in the file are deleted.
#
# The list and the pages change as members come and go: delete their copies in fetch.py's cache (the files named
# ...-legislators, ...-GetSponsors and ...-<member's name>) and run this again to bring the file up to date.
#
# Run:  cd wa/data && PYTHONDONTWRITEBYTECODE=1 python3 legislators.py     (needs Pillow; 300 or so pages and
#       photos, 120 MB, are fetched once into fetch.py's cache, a second apart)
import hashlib
import html
import io
import json
import pathlib
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET

from PIL import Image

from fetch import CACHE, fetch

LEG = 'https://leg.wa.gov'
LIST = LEG + '/legislators/?activeView=DistrictsAndCounties'
SPONSORS = 'https://wslwebservices.leg.wa.gov/SponsorService.asmx/GetSponsors?biennium=2025-26'

MADE = '2026-12-02'
PHOTO = {'w': 120, 'h': 160, 'quality': 80}            # (px) a portrait's size as kept, 3:4 as the Legislature's are
PAUSE = 1.0                                            # (s) between two downloads from the Legislature
HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / 'legislators'
PARTY = {'Democrat': 'D', 'Republican': 'R'}


def polite(url, name=None):
    """fetch.py's fetch, with a pause before each file the cache has not got"""
    path = CACHE / name if name else None
    if not (path and path.exists()):
        time.sleep(PAUSE)
    return fetch(url, name)


def text(s):
    """a bit of the page's HTML as plain text"""
    return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<br\s*/?>', ', ', re.sub(r'<(?!br)[^>]+>', ' ', s)))).strip(' ,')


# ── the seats, from the list ──
page = polite(LIST, 'legislators-districts-and-counties.html').read_text(encoding='utf-8')
rows = re.findall(r'<tr id="member-(\d+)" data-id="[^"]*" data-name="([^"]*)" data-chamber="([^"]*)" '
                  r'data-district="(\d+)" data-party="([^"]*)">(.*?)</tr>', page, re.S)
seats, counties = [], {}
for mid, name, chamber, district, party, cells in rows:
    link = urllib.parse.quote(html.unescape(re.search(r'class="member-column"><a href="([^"]+)"', cells).group(1)), safe="/:-")   # (T'wina, Saldaña)
    position = re.search(r'class="position-column" data-value="(-?\d+)"', cells).group(1)
    where = text(re.search(r'class="counties-column">(.*?)</td>', cells, re.S).group(1))
    d = int(district)
    counties.setdefault(d, [c.strip().replace(' (P)', ' (part)') for c in where.split(',') if c.strip()])
    seats.append({'district': d, 'chamber': 'senate' if chamber == 'Senate' else 'house',
                  **({'position': int(position)} if chamber != 'Senate' else {}),
                  'name': html.unescape(name), 'party': PARTY[party], 'id': int(mid), 'web': LEG + link})
for d in range(1, 50):
    mine = [s for s in seats if s['district'] == d]
    assert sorted((s['chamber'], s.get('position', 0)) for s in mine) == [('house', 1), ('house', 2), ('senate', 0)], \
        f'district {d} has not one senator and two representatives: {mine}'
assert len(seats) == 147 and sorted(counties) == list(range(1, 50))

# ── their phones and emails, from the sponsor service ──
ns = {'w': 'http://WSLWebServices.leg.wa.gov/'}
root = ET.parse(polite(SPONSORS, 'legislators-GetSponsors-2025-26.xml')).getroot()
sponsor = {int(m.findtext('w:Id', namespaces=ns)): {k: (m.findtext(f'w:{k}', namespaces=ns) or '').strip()
                                                    for k in ('Name', 'District', 'Agency', 'Phone', 'Email')}
           for m in root.findall('w:Member', ns)}

# ── each member's page: the office, the phone, the contact form, the portrait ──
OUT.mkdir(exist_ok=True)
kept, bytes_, lacking = set(), 0, []
for s in seats:
    slug = s['web'].rsplit('/', 1)[1]
    me = polite(s['web'], f'legislators-{slug}.html').read_text(encoding='utf-8')
    office = re.search(r'Olympia Office</p>\s*<p[^>]*>(.*?)</p>', me, re.S)
    phone = re.search(r'>Phone</p>\s*<p[^>]*><a href="tel:\d+">([^<]+)</a>', me)
    form = re.search(r'href="(https://app\.leg\.wa\.gov/pbc/[^"]+)"', me)
    sp = sponsor.get(s['id'])
    if sp:
        assert sp['District'] == str(s['district']) and sp['Agency'].lower() == s['chamber'], f'{s["name"]}: the two sources disagree'
    if office:
        s['office'] = text(office.group(1))
    s['phone'] = phone.group(1).strip() if phone else (sp or {}).get('Phone') or None
    if sp and sp['Email']:
        s['email'] = sp['Email']
    if form:
        s['contact'] = form.group(1)
    pic = re.search(r'<img src="(/memberphoto/\d+\.jpg)"', me)
    if not pic:
        lacking.append(s['name'])
        continue
    try:
        im = Image.open(polite(LEG + pic.group(1), f'legislators-photo-{s["id"]}.jpg')).convert('RGB')
    except RuntimeError:                                 # (the page names a portrait the site has not got yet)
        lacking.append(s['name'])
        continue
    w = min(im.width, round(im.height * PHOTO['w'] / PHOTO['h']))           # (cut to 3:4 from the middle across and the top down)
    h = round(w * PHOTO['h'] / PHOTO['w'])
    im = im.crop(((im.width - w) // 2, 0, (im.width - w) // 2 + w, h)).resize((PHOTO['w'], PHOTO['h']), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=PHOTO['quality'], optimize=True, progressive=True)
    data = buf.getvalue()
    file = f'{s["id"]}.{hashlib.sha256(data).hexdigest()[:10]}.jpg'
    (OUT / file).write_bytes(data)
    kept.add(file); bytes_ += len(data)
    s['photo'] = f'legislators/{file}'
for old in OUT.glob('*.jpg'):
    if old.name not in kept:
        old.unlink()

ORDER = ['district', 'chamber', 'position', 'name', 'party', 'photo', 'email', 'phone', 'office', 'web', 'contact', 'id']
members = [{k: s[k] for k in ORDER if s.get(k) is not None}
           for s in sorted(seats, key=lambda s: (s['district'], s['chamber'] == 'house', s.get('position', 0)))]
out = {
    'source': 'Members, contact details and photos: Washington State Legislature (leg.wa.gov), 2025-26: its list of '
              'legislators by district and county, its sponsor web service and each member\'s page.',
    'made': MADE,
    'session': '2025-2026',
    'about': 'Who holds each seat of the 49 legislative districts now, as the Legislature lists them. Made by '
             'legislators.py, which says how to bring it up to date; to change it by hand, a member is { district, '
             'chamber: "senate" | "house", position: 1 | 2 (the House only), name, party, photo (a path under '
             'wa/data/, in legislators/), email, phone, office, web, contact, note }, everything after party may be '
             'left out, and the page shows whatever is here (with no members, "Members to come").',
    'members': members,
    'districts': [{'district': d, 'counties': counties[d]} for d in range(1, 50)],
}
assert all(m.get('web') for m in members), 'a member has no page'
thin = [m['name'] for m in members if not (m.get('phone') and m.get('office'))]
(HERE / 'legislators.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')

no_email = [m['name'] for m in members if 'email' not in m]
print(f'legislators.json {(HERE / "legislators.json").stat().st_size / 1024:.0f} KB: {len(members)} members '
      f'(49 senators, 98 representatives); {len(kept)} portraits, {bytes_ / 1024:.0f} KB in all; '
      f'without a portrait: {", ".join(lacking) or "none"}; without an email: {", ".join(no_email) or "none"}; '
      f'without a phone or an office: {", ".join(thin) or "none"}')
