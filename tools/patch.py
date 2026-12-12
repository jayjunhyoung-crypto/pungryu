"""apply (old, new) pairs to src/game.js; every old must appear exactly once"""
import sys, json
def apply(pairs, path='/home/claude/pungryu/src/game.js'):
    s = open(path, encoding='utf-8').read()
    for i, (old, new) in enumerate(pairs):
        n = s.count(old)
        if n != 1:
            raise SystemExit(f'pair {i}: found {n} times: {old[:120]!r}')
        s = s.replace(old, new)
    open(path, 'w', encoding='utf-8').write(s)
    print('applied', len(pairs))
