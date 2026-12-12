# Озвучка реплик через ElevenLabs. Ключ берётся из секрета, в файлы и лог не пишется.
import json, os, sys, urllib.request, urllib.error, time
KEY = os.environ.get('ELEVENLABS_API_KEY', '').strip()
API = 'https://api.elevenlabs.io'
D = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(D, '..', 'public', 'audio', 'voice')
status = {'time': time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()), 'key_present': bool(KEY), 'done': [], 'skipped': [], 'errors': []}

def call(path, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'xi-api-key': KEY, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return r.read(), None
    except urllib.error.HTTPError as e:
        return None, '%s %s' % (e.code, e.read()[:400].decode('utf-8', 'replace'))
    except Exception as e:
        return None, str(e)[:300]

def load(name, default):
    p = os.path.join(D, name)
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else default

def save(name, obj):
    json.dump(obj, open(os.path.join(D, name), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if KEY:
    raw, err = call('/v1/voices')
    if err: status['errors'].append('voices: ' + err)
    else:
        save('available_voices.json', [{'id': v.get('voice_id'), 'name': v.get('name'), 'category': v.get('category'),
              'labels': v.get('labels'), 'description': v.get('description'),
              'languages': [x.get('language') for x in (v.get('verified_languages') or [])]} for v in json.loads(raw).get('voices', [])])
    raw, err = call('/v1/models')
    if err: status['errors'].append('models: ' + err)
    else:
        save('available_models.json', [{'id': m.get('model_id'), 'name': m.get('name'), 'tts': m.get('can_do_text_to_speech'),
              'languages': [l.get('language_id') for l in (m.get('languages') or [])]} for m in json.loads(raw)])
    cast = load('cast.json', {})
    os.makedirs(OUT, exist_ok=True)
    for ln in load('lines.json', []):
        out = os.path.join(OUT, ln['id'] + '.mp3')
        if os.path.exists(out):
            status['skipped'].append(ln['id']); continue
        if ln.get('sfx'):
            raw, err = call('/v1/sound-generation', {'text': ln['text'], 'duration_seconds': ln.get('seconds', 3)})
        else:
            vid = cast.get(ln['voice'], {}).get('id')
            if not vid:
                status['errors'].append(ln['id'] + ': нет голоса ' + ln['voice']); continue
            body = {'text': ln['text'], 'model_id': ln.get('model') or cast[ln['voice']].get('model', 'eleven_multilingual_v2')}
            if cast[ln['voice']].get('settings'): body['voice_settings'] = cast[ln['voice']]['settings']
            raw, err = call('/v1/text-to-speech/%s?output_format=mp3_44100_128' % vid, body)
        if err: status['errors'].append(ln['id'] + ': ' + err)
        else:
            open(out, 'wb').write(raw); status['done'].append(ln['id'])
else:
    status['errors'].append('секрет ELEVENLABS_API_KEY пуст')
save('status.json', status)
print(json.dumps({k: (len(v) if isinstance(v, list) and k != 'errors' else v) for k, v in status.items()}, ensure_ascii=False))
