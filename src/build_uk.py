import re,sys
src=open('index.ru.html',encoding='utf-8').read()
D={}
for ln in open('uk.tsv',encoding='utf-8'):
    ln=ln.rstrip('\n')
    if not ln.strip(): continue
    k,v=ln.split('\t')
    tail=k[len(k.rstrip(' ')):]
    if tail and not v.endswith(' '): v+=tail
    D[k]=v
SKIP_HTML={'Заметка'}
head,script=src.split('<script>\n(function(){',1)
used=set()
def js(m):
    c=m.group(1)
    if c in D: used.add(c); return "'"+D[c]+"'"
    return m.group(0)
script=re.sub(r"'((?:[^'\\\n]|\\.)*)'",js,script)
def node(m):
    raw=m.group(1); t=raw.strip()
    if t in D and t not in SKIP_HTML:
        used.add(t); return '>'+raw.replace(t,D[t])+'<'
    return m.group(0)
head=re.sub(r'>([^<>]+)<',node,head)
def attr(m):
    if m.group(2) in D: used.add(m.group(2)); return m.group(1)+'="'+D[m.group(2)]+'"'
    return m.group(0)
head=re.sub(r'(placeholder|aria-label)="([^"]+)"',attr,head)
assert 'По<span>м</span>ни' in head
head=head.replace('По<span>м</span>ни','Па<span>м</span>’ятай')
head=head.replace('<html lang="ru">','<html lang="uk">')
out=head+'<script>\n(function(){'+script
open('index.html','w',encoding='utf-8').write(out)
unused=[k for k in D if k not in used]
print('dict',len(D),'used',len(used),'unused',unused)
# leftovers with russian-only letters in player-facing code
ru=re.compile('[ыэъё]|[А-Яа-я]')
left=[]
for m in re.finditer(r"'((?:[^'\\\n]|\\.)*)'",script):
    c=m.group(1)
    if re.search('[ыэъёЫЭЪЁ]',c): left.append(c)
print('JS leftovers with ru letters:',len(left))
for x in dict.fromkeys(left): print('  ',x[:90])
