import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCode, CPP_EXAMPLE, JAVA_EXAMPLE, SQL_EXAMPLE } from '../src/engines/codeDetective.js';
const titles = (c, l) => analyzeCode(c, l).findings.map((f) => f.title);
test('C++ example is caught', () => { const t = titles(CPP_EXAMPLE, 'cpp'); assert.ok(t.some((x) => /Missing semicolon/.test(x))); assert.ok(t.some((x) => /Assignment in condition/.test(x))); assert.ok(t.some((x) => /Integer division/.test(x))); });
test('Java example is caught', () => { const t = titles(JAVA_EXAMPLE, 'java'); assert.ok(t.some((x) => /Missing import/.test(x))); assert.ok(t.some((x) => /Strings compared/.test(x))); assert.ok(t.some((x) => /outside marks/.test(x))); });
test('SQL example is caught', () => { const t = titles(SQL_EXAMPLE, 'sql'); assert.ok(t.some((x) => /NULL/.test(x))); assert.ok(t.some((x) => /DELETE without WHERE/.test(x))); assert.ok(t.some((x) => /GROUP BY/.test(x))); assert.ok(t.some((x) => /JOIN without ON/.test(x))); });
test('correct programs raise no false alarms', () => {
  assert.deepEqual(titles('#include <iostream>\nusing namespace std;\nint main(){\n  int a[3]={1,2,3};\n  for(int i=0;i<3;i++){\n    cout<<a[i]<<endl;\n  }\n  return 0;\n}\n', 'cpp'), []);
  assert.deepEqual(titles('import java.util.*;\npublic class M {\n  public static void main(String[] args) {\n    List<Integer> x = new ArrayList<>();\n    String s = "a" +\n      x.size();\n  }\n}\n', 'java'), []);
  assert.deepEqual(titles('SELECT c.name, COUNT(s.id) AS n\nFROM classes c\nJOIN students s ON s.class_id = c.id\nWHERE c.active = 1\nGROUP BY c.name\nHAVING COUNT(s.id) > 3\nORDER BY n DESC;\n', 'sql'), []);
  assert.deepEqual(titles('SELECT name FROM students WHERE marks > (SELECT AVG(marks) FROM students);\n', 'sql'), []);
});
test('comments and strings are ignored', () => {
  assert.deepEqual(titles('-- WHERE x = NULL\nSELECT a FROM t WHERE b = \'x = NULL\';', 'sql'), []);
  assert.deepEqual(titles('#include <iostream>\nint main(){ std::cout << "if (a = 1) x"; // y = 2\n return 0; }\n', 'cpp'), []);
});
