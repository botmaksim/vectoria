import { fireEvent, render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import Timeline from '../../src/components/Timeline.svelte';
import { timeState } from '../../src/state/timeState';

describe('Timeline component', () => {
  beforeEach(() => {
    timeState.set({
      t: 3.5,
      isPlaying: true,
      speed: 1.0,
      isLooping: false,
      maxT: 10,
    });
  });

  it('controls playback, reset, looping, speed/time inputs, and collapse toggle', async () => {
    const { container } = render(Timeline);

    expect(container.textContent).toContain('t = 3.50');

    await fireEvent.click(screen.getByLabelText('Pause Timeline'));
    expect(get(timeState).isPlaying).toBe(false);

    await fireEvent.click(screen.getByLabelText('Play Timeline'));
    expect(get(timeState).isPlaying).toBe(true);

    await fireEvent.click(screen.getByLabelText('Reset Time'));
    expect(get(timeState).t).toBe(0);

    await fireEvent.click(screen.getByLabelText('Toggle Loop'));
    expect(get(timeState).isLooping).toBe(true);

    // Edit speed (initially '1'), current time (initially '0'), and maxT (initially '10') controls directly
    const inputs = Array.from(container.querySelectorAll('input'));
    for (const input of inputs) {
      if (input.value === '1') {
        await fireEvent.input(input, { target: { value: '2.5' } });
      } else if (input.value === '0') {
        await fireEvent.input(input, { target: { value: '4' } });
      } else if (input.value === '10') {
        await fireEvent.input(input, { target: { value: '20' } });
      }
    }
    expect(get(timeState).speed).toBe(2.5);
    expect(get(timeState).t).toBe(4);
    expect(get(timeState).maxT).toBe(20);

    await fireEvent.click(screen.getByLabelText('Toggle Timeline'));
    expect(container.querySelector('.timeline-container')?.classList.contains('collapsed')).toBe(
      true
    );
  });
});
