"""Build the JB74 entirely from its native Blender cage."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from studio import build

build(True)
