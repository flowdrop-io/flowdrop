<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import SwimlaneDecorator from '../stories/SwimlaneDecorator.svelte';
  // The component is imported last: see `LoopbackLanes.stories.svelte`.
  import SwimlaneLayer from './SwimlaneLayer.svelte';

  const { Story } = defineMeta({
    title: 'Editor/Canvas/Swimlanes',
    component: SwimlaneLayer,
    tags: ['autodocs'],
    parameters: { layout: 'centered' }
  });

  const lane = (id: string, label: string, size = 140) => ({ id, label, size, nodes: [] });
  const set = (label: string, lanes: ReturnType<typeof lane>[], at: [number, number] = [0, 0]) => ({
    label,
    at,
    length: 1000,
    lanes
  });
</script>

<Story
  asChild
  name="Three lanes"
  parameters={{
    docs: {
      description: {
        story:
          'Drag a lane name or the title to move, an edge to resize. Tab to a lane name: Enter opens its menu, F2 renames, Shift and arrows change the size.'
      }
    }
  }}
>
  <SwimlaneDecorator
    sets={{
      a: set('Order handling', [
        lane('sales', 'Sales'),
        lane('warehouse', 'Warehouse'),
        lane('finance', 'Finance')
      ])
    }}
    cards={[
      ['Take order', 160, 70],
      ['Pick items', 460, 210],
      ['Send invoice', 700, 350]
    ]}
  />
</Story>

<Story asChild name="Group box">
  <SwimlaneDecorator
    sets={{ a: set('Notify the customer', [lane('one', '', 220)]) }}
    cards={[
      ['Write mail', 160, 90],
      ['Send mail', 480, 90]
    ]}
  />
</Story>

<Story asChild name="Long names">
  <SwimlaneDecorator
    sets={{
      a: set('Editorial review of articles that were handed in by external authors', [
        lane('a', 'Editors in chief and their deputies for the weekend edition', 100),
        lane('b', 'Translationandlocalisationdepartment', 180)
      ])
    }}
  />
</Story>

<Story asChild name="Two sets">
  <SwimlaneDecorator
    sets={{
      a: set('Who does it', [lane('a', 'Sales', 100), lane('b', 'Support', 100)]),
      b: set('Where it runs', [lane('c', 'Shop', 120), lane('d', 'Back office', 120)], [0, 290])
    }}
  />
</Story>

<Story asChild name="Empty lane">
  <SwimlaneDecorator
    sets={{ a: set('Order handling', [lane('a', 'Sales'), lane('b', 'Not used yet')]) }}
    cards={[['Take order', 160, 70]]}
  />
</Story>

<Story
  asChild
  name="Read only"
  parameters={{
    docs: {
      description: {
        story: 'On a canvas that cannot be edited the lanes are drawn and read out, and stay put.'
      }
    }
  }}
>
  <SwimlaneDecorator
    editable={false}
    sets={{ a: set('Order handling', [lane('a', 'Sales'), lane('b', 'Warehouse')]) }}
    cards={[
      ['Take order', 160, 70],
      ['Pick items', 460, 210]
    ]}
  />
</Story>
