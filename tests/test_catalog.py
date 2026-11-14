import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from game_catalog import catalog


class CatalogTests(unittest.TestCase):
    def test_numeric_constants_and_preserved_mixins(self):
        data = catalog("""
const width = 2 * tileWidth;
const shared = mixColliderRounded(-width / 2, -4, width, 12, 3, false);
export const bench = doodad(n('bench-1'), sprites.bench_1, 37, 20, 1, shared, mixWalkablePlatform(-35, -5, 75, 30), createWaterBobbing());
""")
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]['boxes'][0]['x'], -32)
        self.assertEqual(data[0]['boxes'][0]['tall'], False)
        self.assertEqual(data[0]['extraCode'], ['createWaterBobbing()'])
        self.assertEqual(data[0]['palette'], 1)

    def test_replaced_colliders_match_engine_assignment(self):
        data = catalog("""
export const test = doodad(n('test'), sprites.test, 0, 0, 0, mixColliderRect(0, 0, 10, 8), mixColliders(collider(20, 0, 10, 8), ...taperColliderNE(30, 0, 20, 8)));
""")
        self.assertEqual([box['x'] for box in data[0]['boxes']], [20, 30])

    def test_dynamic_or_unresolved_collisions_are_not_exposed_as_complete(self):
        data = catalog("""
export const test = doodad(n('test'), sprites.test, getOffset(), 0);
export const other = doodad(n('other'), sprites.test, 0, 0, 0, unknownCollider);
export const third = doodad(n('third'), sprites.test, 0, 0, 0, mixColliderRect(some.x, 0, 10, 10));
""")
        self.assertEqual(data, [])

    def test_real_game_bench(self):
        path = Path(__file__).resolve().parents[1] / os.environ.get('GAME_PROJECT_PATH', '../game') / 'packages/game-core/src/common/entities.ts'
        if not path.is_file():
            self.skipTest('Game source is unavailable')
        data = catalog(path.read_text(encoding='utf-8'))
        bench = next(entity for entity in data if entity['varName'] == 'bench1')
        self.assertEqual((bench['ox'], bench['oy']), (37, 20))
        self.assertEqual(len(bench['boxes']), 2)
        self.assertEqual(bench['boxes'][0]['w'], 75)


if __name__ == '__main__':
    unittest.main()
