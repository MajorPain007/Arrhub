import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFormat, importFormat, type CustomFormat, type Spec } from './customformat.ts';

const schema = (): Spec[] => [
  {
    name: '',
    implementation: 'ReleaseTitleSpecification',
    implementationName: 'Release Title',
    infoLink: 'https://wiki.servarr.com/sonarr/settings#custom-formats-2',
    negate: false,
    required: false,
    fields: [{ order: 0, name: 'value', label: 'Regular Expression', helpText: 'Custom Format RegEx is Case Insensitive', type: 'textbox' }],
  },
  {
    name: '',
    implementation: 'LanguageSpecification',
    implementationName: 'Language',
    infoLink: 'https://wiki.servarr.com/sonarr/settings#custom-formats-2',
    negate: false,
    required: false,
    fields: [{ order: 0, name: 'value', label: 'Language', type: 'select', value: 0 }],
  },
  {
    name: '',
    implementation: 'SizeSpecification',
    implementationName: 'Size',
    negate: false,
    required: false,
    fields: [
      { order: 0, name: 'min', label: 'Minimum Size', type: 'number', value: 0 },
      { order: 1, name: 'max', label: 'Maximum Size', type: 'number', value: 0 },
    ],
  },
];

const format = (): CustomFormat => ({
  name: 'x265 (HD)',
  includeCustomFormatWhenRenaming: true,
  specifications: [
    {
      name: 'x265',
      implementation: 'ReleaseTitleSpecification',
      implementationName: 'Release Title',
      infoLink: 'https://wiki.servarr.com/sonarr/settings#custom-formats-2',
      negate: false,
      required: true,
      fields: [{ order: 0, name: 'value', label: 'Regular Expression', helpText: 'Custom Format RegEx is Case Insensitive', type: 'textbox', value: '(((x|h)\\.?265)|(HEVC))' }],
    },
    {
      name: 'No dub',
      implementation: 'LanguageSpecification',
      implementationName: 'Language',
      infoLink: 'https://wiki.servarr.com/sonarr/settings#custom-formats-2',
      negate: true,
      required: false,
      fields: [{ order: 0, name: 'value', label: 'Language', type: 'select', value: 8 }],
    },
  ],
});

test('export is indented by two spaces and looks like the export of the original interface', () => {
  const text = exportFormat({ ...format(), id: 7 });
  assert.equal(text, JSON.stringify(JSON.parse(text), null, 2));
  assert.deepEqual(JSON.parse(text), {
    name: 'x265 (HD)',
    includeCustomFormatWhenRenaming: true,
    specifications: [
      { name: 'x265', implementation: 'ReleaseTitleSpecification', negate: false, required: true, fields: { value: '(((x|h)\\.?265)|(HEVC))' } },
      { name: 'No dub', implementation: 'LanguageSpecification', negate: true, required: false, fields: { value: 8 } },
    ],
  });
});

test('export has no id, no implementation name, no info link and no presets', () => {
  const text = exportFormat({ ...format(), id: 7 });
  assert.doesNotMatch(text, /"id"/);
  assert.doesNotMatch(text, /implementationName/);
  assert.doesNotMatch(text, /infoLink/);
  assert.doesNotMatch(text, /presets/);
});

test('export of several fields maps each name to its value', () => {
  const cf: CustomFormat = {
    name: 'Size',
    includeCustomFormatWhenRenaming: false,
    specifications: [{ ...schema()[2]!, name: 'Big', fields: [{ ...schema()[2]!.fields[0]!, value: 5 }, { ...schema()[2]!.fields[1]!, value: 50 }] }],
  };
  assert.deepEqual(JSON.parse(exportFormat(cf)).specifications[0].fields, { min: 5, max: 50 });
});

test('a format without specifications can be exported and imported', () => {
  const cf: CustomFormat = { name: 'Empty', includeCustomFormatWhenRenaming: false, specifications: [] };
  assert.deepEqual(JSON.parse(exportFormat(cf)), { name: 'Empty', includeCustomFormatWhenRenaming: false, specifications: [] });
  assert.deepEqual(importFormat(exportFormat(cf), schema()), cf);
});

test('import builds the format from the schema of the same implementation and the values of the text', () => {
  const text = JSON.stringify({
    name: 'Mixed',
    includeCustomFormatWhenRenaming: true,
    specifications: [
      { name: 'Title', implementation: 'ReleaseTitleSpecification', negate: true, required: true, fields: { value: 'abc' } },
      { name: 'Small', implementation: 'SizeSpecification', negate: false, required: false, fields: { max: 9 } },
    ],
  });
  const cf = importFormat(text, schema());
  assert.equal('id' in cf, false);
  assert.equal(cf.name, 'Mixed');
  assert.equal(cf.includeCustomFormatWhenRenaming, true);
  assert.deepEqual(cf.specifications[0], {
    name: 'Title',
    implementation: 'ReleaseTitleSpecification',
    implementationName: 'Release Title',
    infoLink: 'https://wiki.servarr.com/sonarr/settings#custom-formats-2',
    negate: true,
    required: true,
    fields: [{ order: 0, name: 'value', label: 'Regular Expression', helpText: 'Custom Format RegEx is Case Insensitive', type: 'textbox', value: 'abc' }],
  });
  const size = cf.specifications[1]!;
  assert.equal(size.implementationName, 'Size');
  assert.deepEqual(size.fields.map((f) => [f.name, f.value]), [['min', 0], ['max', 9]]);
});

test('import does not change the schema', () => {
  const s = schema();
  importFormat(exportFormat(format()), s);
  assert.deepEqual(s, schema());
});

test('export and import again give back the format without its id', () => {
  const original = format();
  assert.deepEqual(importFormat(exportFormat({ ...original, id: 3 }), schema()), original);
});

test('an invalid text is reported as an error with a readable message', () => {
  assert.throws(() => importFormat('not json', schema()), (e: Error) => e instanceof Error && /JSON/i.test(e.message));
  assert.throws(() => importFormat('', schema()), (e: Error) => e instanceof Error && /JSON/i.test(e.message));
});

test('JSON that is not an object is rejected', () => {
  for (const text of ['[]', '5', '"x"', 'null']) {
    assert.throws(() => importFormat(text, schema()), (e: Error) => e instanceof Error && /object/i.test(e.message), text);
  }
});

test('a missing name is rejected', () => {
  assert.throws(() => importFormat('{"specifications":[]}', schema()), (e: Error) => e instanceof Error && /name/i.test(e.message));
});

test('specifications that are no array are rejected', () => {
  assert.throws(() => importFormat('{"name":"a","specifications":{}}', schema()), (e: Error) => e instanceof Error && /specifications/i.test(e.message));
});

test('an unknown implementation is rejected and named in the message', () => {
  const text = JSON.stringify({ name: 'a', specifications: [{ name: 'x', implementation: 'NopeSpecification', negate: false, required: false, fields: {} }] });
  assert.throws(() => importFormat(text, schema()), (e: Error) => e instanceof Error && e.message.includes('NopeSpecification'));
});

test('import reads the fields of the API form, a list of name and value', () => {
  const text = JSON.stringify({
    name: 'Api',
    specifications: [
      { name: 'Title', implementation: 'ReleaseTitleSpecification', fields: [{ name: 'value', value: 'abc' }] },
      { name: 'Small', implementation: 'SizeSpecification', fields: [{ name: 'max', value: 9 }] },
    ],
  });
  const cf = importFormat(text, schema());
  assert.deepEqual(cf.specifications[0]!.fields.map((f) => [f.name, f.value]), [['value', 'abc']]);
  assert.deepEqual(cf.specifications[1]!.fields.map((f) => [f.name, f.value]), [['min', 0], ['max', 9]]);
});
