"""Read the game's declarative entities without running TypeScript or changing files.

Only constructors with statically resolvable numeric arguments are imported.
Other mixins are retained as source expressions for export into entities.ts.
"""
import ast
import json
import operator
import re


def clean_comments(text):
    pattern = r"('(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\")|//[^\n]*|/\*[\s\S]*?\*/"
    return re.sub(pattern, lambda m: m[1] if m[1] else ' ', text)


def split_args(text, delimiter=',', first_only=False):
    result, start, depth, quote, escaped = [], 0, 0, None, False
    for i, char in enumerate(text):
        if quote:
            if escaped:
                escaped = False
            elif char == '\\':
                escaped = True
            elif char == quote:
                quote = None
        elif char in "'\"`":
            quote = char
        elif char in '([{':
            depth += 1
        elif char in ')]}':
            depth -= 1
        elif char == delimiter and depth == 0:
            result.append(text[start:i].strip())
            if first_only:
                return result
            start = i + 1
    result.append(text[start:].strip())
    return [item for item in result if item]


def call(expression):
    expression = expression.strip().removeprefix('...').strip()
    match = re.fullmatch(r'([\w$]+)\s*\(([\s\S]*)\)', expression)
    return (match[1], split_args(match[2])) if match else (None, [])


def catalog(source):
    source = clean_comments(source)
    constants = {}
    for match in re.finditer(r'^(?:export\s+)?const\s+([\w$]+)\s*=\s*', source, re.M):
        # A top-level declaration may span multiple lines and contain semicolons
        # inside arrow-function blocks; split only at depth zero.
        constants[match[1]] = split_args(source[match.end():], ';', first_only=True)[0]
    binary = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv}

    def number(expression, seen=frozenset()):
        def read(node):
            if isinstance(node, ast.Constant) and isinstance(node.value, (int, float, bool)):
                return node.value
            if isinstance(node, ast.Name):
                if node.id in ('true', 'false'):
                    return node.id == 'true'
                if node.id in ('tileWidth', 'tileHeight'):
                    return 32 if node.id == 'tileWidth' else 24
                if node.id in constants and node.id not in seen:
                    return number(constants[node.id], seen | {node.id})
            if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
                return -read(node.operand) if isinstance(node.op, ast.USub) else read(node.operand)
            if isinstance(node, ast.BinOp) and type(node.op) in binary:
                return binary[type(node.op)](read(node.left), read(node.right))
            raise ValueError('Dynamic expression')
        result = read(ast.parse(expression.strip(), mode='eval').body)
        if not isinstance(result, bool) and (abs(result) > 8192 or result != result):
            raise ValueError('Numeric limit')
        return result

    mapping = {'mixColliderRect': 'colliderRect', 'collider': 'colliderRect', 'mixColliderRounded': 'colliderRound',
               'mixWalkablePlatform': 'walkable', 'mixInteract': 'interact', 'mixItemTrigger': 'trigger',
               'mixTrigger': 'zone', 'mixCover': 'cover', 'mixBounds': 'bounds'}
    for prefix in ('taper', 'skew', 'triangle'):
        for direction in ('SE', 'SW', 'NW', 'NE'):
            mapping[prefix + 'Collider' + direction] = prefix + 'Collider' + direction

    def regions(expression, seen=frozenset()):
        expression = expression.strip().removeprefix('...').strip()
        if expression in constants and expression not in seen:
            return regions(constants[expression], seen | {expression})
        name, args = call(expression)
        if name == 'mixColliders':
            return [box for arg in args for box in regions(arg, seen)]
        if name not in mapping or len(args) < 4:
            raise ValueError('Non-geometric mixin')
        x, y, w, h = [number(arg) for arg in args[:4]]
        box = dict(type=mapping[name], x=x, y=y, w=w, h=h)
        if name == 'mixColliderRounded':
            box.update(stepsCount=number(args[4]), tall=bool(number(args[5])) if len(args) > 5 else True)
        elif name in ('collider', 'mixColliderRect'):
            box.update(tall=bool(number(args[4])) if len(args) > 4 else True, exact=bool(number(args[5])) if len(args) > 5 else False)
        elif 'Collider' in name or name == 'mixTrigger':
            box['tall'] = bool(number(args[4])) if len(args) > 4 else True
        elif name == 'mixInteract':
            box['interactRange'] = number(args[4]) if len(args) > 4 else 3
        elif name == 'mixItemTrigger':
            box['itemType'] = args[4] if len(args) > 4 else ''
        return [box]

    entities = []
    for variable, expression in constants.items():
        name, args = call(expression)
        if name not in ('doodad', 'collectable', 'flatCollectable', 'decal', 'decalOffset', 'registerMix'):
            continue
        try:
            id_call, id_args = call(args[0])
            if id_call != 'n':
                continue
            identity = ast.literal_eval(id_args[0])
            if name == 'registerMix':
                continue  # Custom draw functions cannot be represented as a single sprite.
            sprite = re.fullmatch(r'sprites\.([\w$]+)', args[1])
            if not sprite:
                continue
            if name in ('doodad', 'decalOffset'):
                ox, oy = number(args[2]), number(args[3])
                palette = number(args[4]) if len(args) > 4 else 0
                other = args[5:]
            else:
                ox, oy = 0, 0  # The browser calculates these from sprite metadata.
                palette = number(args[2]) if len(args) > 2 else 0
                other = args[3:]
            boxes, extra, unresolved_geometry = [], [], False
            for mixin in other:
                if mixin == 'undefined':
                    continue
                try:
                    imported = regions(mixin)
                    if any(box['type'].endswith(('Rect', 'Round')) or 'Collider' in box['type'] for box in imported):
                        # Actual mixColliders assignment replaces the prior collider list.
                        boxes = [b for b in boxes if not (b['type'] in ('colliderRect', 'colliderRound') or 'Collider' in b['type'])]
                    boxes.extend(imported)
                except (ValueError, SyntaxError, KeyError, IndexError, TypeError, ZeroDivisionError, RecursionError):
                    extra.append(mixin)
                    if re.search(r'collid', mixin, re.I):
                        unresolved_geometry = True
            if unresolved_geometry:
                continue  # Never present incomplete collision geometry as an editable preset.
            for i, box in enumerate(boxes):
                box['id'] = f'game_{variable}_{i}'
            entities.append(dict(version=2, varName=variable, strName=identity, spriteName=sprite[1], regType=name,
                                 ox=ox, oy=oy, palette=palette, boxes=boxes, gameFunctions=[], extraCode=extra))
        except (ValueError, SyntaxError, IndexError, TypeError, ZeroDivisionError, RecursionError):
            continue
    return sorted(entities, key=lambda item: item['varName'].lower())


if __name__ == '__main__':
    from pathlib import Path
    source = Path(__file__).resolve().parent.parent / 'game/packages/game-core/src/common/entities.ts'
    print(json.dumps(catalog(source.read_text(encoding='utf-8')), ensure_ascii=True))
