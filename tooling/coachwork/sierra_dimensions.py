"""Verify the assembled JB74 panels and tyres, independently of their design cage.

python sierra_dimensions.py [path/to/model.blend] [--json report.json]
"""
import argparse
import json
import math
from pathlib import Path

import bpy
import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('model', nargs='?', type=Path, default=Path('outputs/coachwork/jimny-jb74.blend'))
parser.add_argument('--json', type=Path)
args = parser.parse_args()
bpy.ops.wm.open_mainfile(filepath=str(args.model.resolve()), load_ui=False, use_scripts=False)

# Convert the applied Blender surfaces to +X left, +Y up, +Z forward.
panels = {}
wheels = {}
for obj in bpy.context.view_layer.objects:
    if obj.type != 'MESH' or obj.name == 'Ground':
        continue
    world = obj.matrix_world
    xyz = np.array([(p.x, p.z, -p.y) for p in (world @ v.co for v in obj.data.vertices)])
    panels[obj.name] = xyz
    if obj.get('wheel'):
        x, y, z = world.translation
        wheels[obj.name] = {
            'hub': [x, z, -y], 'ground': float(xyz[:, 1].min()),
            'diameter': float(np.ptp(xyz[:, 1])), 'width': float(np.ptp(xyz[:, 0]))
        }

def gather(*prefixes):
    return np.concatenate([a for name, a in panels.items() if not prefixes or name.startswith(prefixes)])

def check(name, actual, expected, tolerance=.0001):
    if abs(actual - expected) > tolerance:
        raise ValueError(f'{name} = {actual}, expected {expected} ± {tolerance}')

assert set(wheels) == {'FL', 'FR', 'RL', 'RR'}
for key, data in wheels.items():
    check(key + ' ground', data['ground'], 0, .00001)
    check(key + ' diameter', data['diameter'], .69)
    check(key + ' width', data['width'], .20)
    check(key + ' height', data['hub'][1], .345)
    check(key + ' lateral', data['hub'][0], .7 if key[1] == 'L' else -.7)
    check(key + ' longitudinal', data['hub'][2], 1.209101 if key[0] == 'F' else -1.040899)

vehicle = gather()
body = np.concatenate([v for k, v in panels.items() if not k.startswith('Spare')])
screen = gather('Windshield frame')
centre = screen[np.abs(screen[:, 0]) < .15]
a, b = centre[np.argmin(centre[:, 1])], centre[np.argmax(centre[:, 1])]
values = {
    'length': float(np.ptp(vehicle[:, 2])),
    'bumpers': float(np.ptp(body[:, 2])),
    'height': float(vehicle[:, 1].max()),
    'clearance': float(gather('Chassis', 'Articulated')[:, 1].min()),
    'steel': float(np.ptp(gather('Pressed door skin', 'Continuous wing')[:, 0])),
    'flares': float(np.ptp(gather('Formed wheel arch')[:, 0])),
    'track': wheels['FL']['hub'][0] - wheels['FR']['hub'][0],
    'wheelbase': wheels['FL']['hub'][2] - wheels['RL']['hub'][2],
    'windscreen_degrees': math.degrees(math.atan2(b[1] - a[1], a[2] - b[2]))
}
for key, target in dict(length=3.65, bumpers=3.55, height=1.72, clearance=.21,
                        steel=1.48, flares=1.645, track=1.4, wheelbase=2.25).items():
    check(key, values[key], target)
check('windscreen_degrees', values['windscreen_degrees'], 72, .1)
check('lowest point', vehicle[:, 1].min(), 0, .00001)
print('JB74 dimensions OK', values)
if args.json:
    args.json.write_text(json.dumps(dict(unit='m', values=values, wheels=wheels), indent=2) + '\n',
                         encoding='utf-8')
