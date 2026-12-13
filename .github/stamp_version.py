#!/usr/bin/env python3
"""部署前把 __BUILD_VERSION__ 換成這次版本（.html/.js/.json/.webmanifest）。用法：stamp_version.py <資料夾> <版本>"""
import os, sys
root, ver = sys.argv[1], sys.argv[2]
n = 0
for d, _, fs in os.walk(root):
    for f in fs:
        if f.endswith(('.html', '.js', '.json', '.webmanifest')):
            p = os.path.join(d, f)
            t = open(p, encoding='utf-8').read()
            if '__BUILD_VERSION__' in t:
                open(p, 'w', encoding='utf-8', newline='').write(t.replace('__BUILD_VERSION__', ver)); n += 1
print('stamped', n, 'files ->', ver)
