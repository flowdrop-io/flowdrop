/**
 * Unit Tests - Workflow JSON Schema
 *
 * Tests that the generated JSON Schema is structurally correct and
 * validates FlowDrop workflow documents.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Load the committed schema directly from disk (avoids bundler issues in tests)
const schemaPath = resolve(__dirname, '../../../src/lib/schemas/v1/workflow.schema.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf-8'));

describe('Workflow JSON Schema', () => {
  describe('schema metadata', () => {
    it('should use JSON Schema draft-2020-12', () => {
      expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    });

    it('should have a $id', () => {
      expect(schema.$id).toBe('https://flowdrop.io/schemas/v1/workflow.schema.json');
    });

    it('should have a title and description', () => {
      expect(schema.title).toBe('FlowDrop Workflow');
      expect(schema.description).toBeTruthy();
    });
  });

  describe('root schema structure', () => {
    it('should be an object type', () => {
      expect(schema.type).toBe('object');
    });

    it('should require id, name, nodes, edges, and metadata', () => {
      expect(schema.required).toEqual(
        expect.arrayContaining(['id', 'name', 'nodes', 'edges', 'metadata'])
      );
    });

    it('should define nodes as an array of WorkflowNode', () => {
      expect(schema.properties.nodes.type).toBe('array');
      expect(schema.properties.nodes.items.$ref).toBe('#/$defs/WorkflowNode');
    });

    it('should define edges as an array of WorkflowEdge', () => {
      expect(schema.properties.edges.type).toBe('array');
      expect(schema.properties.edges.items.$ref).toBe('#/$defs/WorkflowEdge');
    });

    it('should reference WorkflowMetadata for metadata', () => {
      expect(schema.properties.metadata.$ref).toBe('#/$defs/WorkflowMetadata');
    });
  });

  describe('$defs completeness', () => {
    const expectedDefs = [
      'WorkflowNode',
      'WorkflowEdge',
      'WorkflowMetadata',
      'NodeMetadata',
      'NodePort',
      'NodeConfig',
      'NodeExtensions',
      'NodeUIExtensions',
      'DynamicPort',
      'Branch',
      'NodeExecutionInfo',
      'NodeExecutionStatus',
      'ConfigSchema',
      'ConfigProperty',
      'OneOfItem',
      'AutocompleteConfig',
      'TemplateVariablesConfig',
      'VariableSchema',
      'TemplateVariable',
      'PortDataSchema',
      'Position',
      'NodeType',
      'NodeCategory',
      'NodeDataType'
    ];

    it.each(expectedDefs)('should contain $defs/%s', (defName) => {
      expect(schema.$defs).toHaveProperty(defName);
    });

    it('should not contain API-only schemas (CreateWorkflowRequest, UpdateWorkflowRequest)', () => {
      expect(schema.$defs).not.toHaveProperty('CreateWorkflowRequest');
      expect(schema.$defs).not.toHaveProperty('UpdateWorkflowRequest');
    });
  });

  describe('ConfigProperty (#74)', () => {
    const props = schema.$defs.ConfigProperty.properties;
    const words = ['string', 'number', 'boolean', 'array', 'object', 'integer', 'null'];

    it('takes a type word or an array of type words, null included', () => {
      const [word, list] = props.type.oneOf;
      expect(word.enum).toEqual(words);
      expect(list.type).toBe('array');
      expect(list.items.enum).toEqual(words);
    });

    it('needs at least one distinct type word in a type array', () => {
      const [, list] = props.type.oneOf;
      expect(list.minItems).toBe(1);
      expect(list.uniqueItems).toBe(true);
    });

    it('does not require a type', () => {
      expect(schema.$defs.ConfigProperty.required ?? []).not.toContain('type');
    });

    it('declares x-data-type as a string', () => {
      expect(props['x-data-type'].type).toBe('string');
    });

    it('declares when_missing as fail or skip, defaulting to fail', () => {
      expect(props.when_missing.enum).toEqual(['fail', 'skip']);
      expect(props.when_missing.default).toBe('fail');
    });
  });

  describe('key definition structures', () => {
    it('WorkflowNode should require id, type, position, and data', () => {
      const def = schema.$defs.WorkflowNode;
      expect(def.required).toEqual(expect.arrayContaining(['id', 'type', 'position', 'data']));
    });

    it('WorkflowEdge should require id, source, and target', () => {
      const def = schema.$defs.WorkflowEdge;
      expect(def.required).toEqual(expect.arrayContaining(['id', 'source', 'target']));
    });

    it('WorkflowMetadata should require schemaVersion, createdAt, and updatedAt', () => {
      const def = schema.$defs.WorkflowMetadata;
      expect(def.required).toEqual(
        expect.arrayContaining(['schemaVersion', 'createdAt', 'updatedAt'])
      );
    });

    it('NodeMetadata should require node_type_id, name, description, category, version, inputs, and outputs', () => {
      const def = schema.$defs.NodeMetadata;
      expect(def.required).toEqual(
        expect.arrayContaining([
          'node_type_id',
          'name',
          'description',
          'category',
          'version',
          'inputs',
          'outputs'
        ])
      );
    });

    it('Position should require x and y', () => {
      const def = schema.$defs.Position;
      expect(def.required).toEqual(expect.arrayContaining(['x', 'y']));
    });

    it('NodeType should enumerate built-in types', () => {
      const def = schema.$defs.NodeType;
      expect(def.enum).toEqual(
        expect.arrayContaining([
          'note',
          'simple',
          'square',
          'tool',
          'gateway',
          'terminal',
          'default'
        ])
      );
    });

    it('NodeConfig should allow additional properties', () => {
      const def = schema.$defs.NodeConfig;
      expect(def.additionalProperties).toBe(true);
    });

    it('ConfigProperty should be recursive (items references itself)', () => {
      const def = schema.$defs.ConfigProperty;
      // items uses allOf with $ref to ConfigProperty
      const itemsRef = def.properties.items.$ref || def.properties.items.allOf?.[0]?.$ref;
      expect(itemsRef).toBe('#/$defs/ConfigProperty');
    });

    it('PortDataSchema should be recursive (properties/items reference itself)', () => {
      const def = schema.$defs.PortDataSchema;
      expect(def.properties.properties.additionalProperties.$ref).toBe('#/$defs/PortDataSchema');
    });
  });

  describe('playground settings', () => {
    const nullable = (def: { anyOf?: Array<{ type?: string }> }) =>
      def.anyOf?.some((branch) => branch.type === 'null') === true;

    it('should expose an optional top-level playground property', () => {
      const ref = schema.properties.playground.allOf[0].$ref;
      expect(ref).toBe('#/$defs/WorkflowPlayground');
      expect(schema.required).not.toContain('playground');
    });

    it('WorkflowPlayground should take a nullable chat, a resolved binding and a free-form source', () => {
      const props = schema.$defs.WorkflowPlayground.properties;
      expect(nullable(props.chat)).toBe(true);
      expect(JSON.stringify(props.chat)).toContain('#/$defs/PlaygroundChatBinding');
      expect(props.resolved.allOf[0].$ref).toBe('#/$defs/PlaygroundChatBinding');
      // plain string, not an enum: unknown values must stay valid
      expect(props.source.type).toBe('string');
      expect(props.source.enum).toBeUndefined();
    });

    it('PlaygroundChatBinding should list replies as an array of reply ports', () => {
      const props = schema.$defs.PlaygroundChatBinding.properties;
      expect(props.replies.type).toBe('array');
      expect(props.replies.items.$ref).toBe('#/$defs/PlaygroundReplyPort');
      expect(props.sub_workflow_replies.type).toBe('boolean');
      expect(props.message.type).toEqual(['string', 'null']);
      expect(nullable(props.history)).toBe(true);
    });

    it('PlaygroundChatHistory should require an input and a limit of at least 1', () => {
      const def = schema.$defs.PlaygroundChatHistory;
      expect(def.required).toEqual(expect.arrayContaining(['input', 'limit']));
      expect(def.properties.limit.type).toBe('integer');
      expect(def.properties.limit.minimum).toBe(1);
    });

    it('PlaygroundReplyPort should require node_id and port', () => {
      expect(schema.$defs.PlaygroundReplyPort.required).toEqual(
        expect.arrayContaining(['node_id', 'port'])
      );
    });

    it('should mark the interface turn as deprecated', () => {
      expect(schema.$defs.WorkflowInterfaceTurn.deprecated).toBe(true);
      expect(schema.$defs.WorkflowInterfaceEntry.properties.turn.allOf[1].deprecated).toBe(true);
    });
  });

  describe('the drawn bus', () => {
    const { $defs } = schema;

    it('describes what is saved, all of it in the metadata', () => {
      const edgeData = Object.keys($defs.WorkflowEdge.properties.data.properties);
      expect(edgeData).not.toEqual(expect.arrayContaining(['bus']));
      expect(edgeData).not.toEqual(expect.arrayContaining(['line']));
      expect($defs.WorkflowBus.properties.lines.anyOf[0].additionalProperties.$ref).toBe(
        '#/$defs/WorkflowBusLine'
      );
      expect($defs.WorkflowBusLine.required).toEqual(['from']);
      expect($defs.WorkflowBus.properties.plugs.items.$ref).toBe('#/$defs/WorkflowBusPlug');
      expect($defs.WorkflowBusPlug.required).toEqual(['node', 'inputs']);
      // an empty map may come back from PHP as []
      const [map, none] = $defs.WorkflowMetadata.properties.buses.anyOf;
      expect(map.additionalProperties.$ref).toBe('#/$defs/WorkflowBus');
      expect(none).toMatchObject({ type: 'array', maxItems: 0 });
      expect($defs.WorkflowBus.required).toEqual(['label', 'path']);
      expect($defs.WorkflowBus.properties.pins.items.$ref).toBe('#/$defs/WorkflowBusPin');
      expect($defs.WorkflowBus.additionalProperties).toBe(true);
      expect($defs.WorkflowBusPin.additionalProperties).toBe(true);
    });

    it('describes how a node type takes a bus', () => {
      expect($defs.NodeExtensions.properties.bus.properties.config.type).toBe('object');
    });
  });

  describe('the drawn lanes', () => {
    const { $defs } = schema;

    it('describes what is saved, all of it in the metadata', () => {
      // an empty map may come back from PHP as []
      const [map, none] = $defs.WorkflowMetadata.properties.swimlanes.anyOf;
      expect(map.additionalProperties.$ref).toBe('#/$defs/WorkflowSwimlanes');
      expect(none).toMatchObject({ type: 'array', maxItems: 0 });
      expect($defs.WorkflowSwimlanes.required).toEqual(['label', 'at', 'length', 'lanes']);
      expect($defs.WorkflowSwimlanes.properties.lanes.items.$ref).toBe('#/$defs/WorkflowLane');
      expect($defs.WorkflowSwimlanes.properties.lanes.minItems).toBe(1);
      // a list that is empty may be left out on the way
      expect($defs.WorkflowLane.required).toEqual(['id', 'label', 'size', 'nodes']);
      expect($defs.WorkflowSwimlanes.additionalProperties).toBe(true);
      expect($defs.WorkflowLane.additionalProperties).toBe(true);
    });

    it('takes a size above 0 only, as reading does', () => {
      const sizes = [$defs.WorkflowLane.properties.size, $defs.WorkflowSwimlanes.properties.length];
      for (const rule of sizes) {
        expect(rule).toMatchObject({ exclusiveMinimum: 0 });
        expect(rule).not.toHaveProperty('minimum');
      }
    });
  });

  describe('no OpenAPI-only properties', () => {
    function findExamples(obj: unknown, path = '', inProperties = false): string[] {
      const found: string[] = [];
      if (obj == null || typeof obj !== 'object') return found;
      for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
        // Keys directly under a `properties` map are data-field names, not
        // OpenAPI annotations — a schema may legitimately declare a property
        // named "examples" (WorkflowInterfaceEntry does).
        if (!inProperties && (key === 'example' || key === 'examples')) {
          found.push(`${path}.${key}`);
        }
        if (typeof value === 'object' && value !== null) {
          found.push(...findExamples(value, `${path}.${key}`, key === 'properties'));
        }
      }
      return found;
    }

    it('should not contain any "example" or "examples" properties', () => {
      const found = findExamples(schema);
      expect(found).toEqual([]);
    });
  });

  describe('schema generation consistency', () => {
    it('committed schema should match freshly generated output', async () => {
      // Dynamically import the generation logic and run it
      const { execSync } = await import('node:child_process');
      const result = execSync('node scripts/generate-schema.mjs --check', {
        cwd: resolve(__dirname, '../../..'),
        encoding: 'utf-8'
      });
      expect(result).toContain('up to date');
    });
  });
});
