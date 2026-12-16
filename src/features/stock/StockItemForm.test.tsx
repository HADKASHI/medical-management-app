import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StockItemForm } from './StockItemForm';
import type { StockItemInput } from './stockItems';

const supplyA: StockItemInput = {
  name: 'Supply A',
  kind: 'supply',
  strength: null,
  unit: 'strip',
  quantity: 50,
  low_stock_threshold: 10,
  pack_size: null,
};

function fillMedicationA() {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Medication A' } });
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'pill' } });
  fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '30' } });
}

function chooseDaily(time: string, amount: string) {
  fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'daily' } });
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: time } });
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: amount } });
}

const saveButton = () => screen.getByRole('button', { name: 'Save' });

describe('Stock Item form', () => {
  it('hides strength for a supply', () => {
    render(<StockItemForm onSubmit={vi.fn()} />);

    expect(screen.getByLabelText('Strength')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });

    expect(screen.queryByLabelText('Strength')).not.toBeInTheDocument();
  });

  it('submits a supply without the strength typed before switching Kind', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Supply A' } });
    fireEvent.change(screen.getByLabelText('Strength'), { target: { value: '50 mg' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'strip' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '12.5' } });
    fireEvent.change(screen.getByLabelText('Low-Stock Threshold'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Supply A',
      kind: 'supply',
      strength: null,
      unit: 'strip',
      quantity: 12.5,
      low_stock_threshold: 10,
      pack_size: null,
    });
  });

  it('sets quantity only at creation; an edit points to Stock Count', () => {
    const onSubmit = vi.fn();
    render(
      <StockItemForm
        initial={{
          name: 'Medication A',
          kind: 'medication',
          strength: '50 mg',
          unit: 'pill',
          quantity: 30,
          low_stock_threshold: 10,
          pack_size: 30,
        }}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.queryByLabelText('Quantity')).not.toBeInTheDocument();
    expect(screen.getByText(/Stock Count/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.not.objectContaining({ quantity: expect.anything() }),
    );
  });

  it('asks a new medication for its Dose Schedule, with no pattern picked', () => {
    render(<StockItemForm onSubmit={vi.fn()} />);

    expect(screen.getByLabelText('Pattern')).toHaveValue('');
    expect(screen.queryByLabelText('Time')).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'daily' } });

    expect(screen.getByLabelText('Time')).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('submits a new medication together with its Dose Schedule', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fillMedicationA();
    chooseDaily('08:00', '1');
    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Medication A',
      kind: 'medication',
      strength: null,
      unit: 'pill',
      quantity: 30,
      low_stock_threshold: 0,
      pack_size: null,
      schedule: {
        pattern: 'daily',
        times: [{ time_of_day: '08:00', amount: 1 }],
        weekdays: null,
        interval_days: null,
        effective_from: null,
      },
    });
  });

  it('asks a supply for no Dose Schedule', () => {
    render(<StockItemForm onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });

    expect(screen.queryByLabelText('Pattern')).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('keeps the typed Dose Schedule when Kind is switched to Supply and back', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fillMedicationA();
    chooseDaily('20:00', '2');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'medication' } });
    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        schedule: expect.objectContaining({ times: [{ time_of_day: '20:00', amount: 2 }] }),
      }),
    );
  });

  it('asks no Dose Schedule when editing a medication', () => {
    render(
      <StockItemForm
        initial={{ ...supplyA, name: 'Medication A', kind: 'medication', unit: 'pill' }}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText('Pattern')).not.toBeInTheDocument();
  });

  it('asks for a Dose Schedule when a supply is changed to a medication', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm initial={supplyA} onSubmit={onSubmit} />);

    expect(screen.queryByLabelText('Pattern')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'medication' } });

    expect(screen.getByLabelText('Pattern')).toHaveValue('');
    expect(saveButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'as_needed' } });
    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Supply A',
      kind: 'medication',
      strength: null,
      unit: 'strip',
      low_stock_threshold: 10,
      pack_size: null,
      schedule: {
        pattern: 'as_needed',
        times: [],
        weekdays: null,
        interval_days: null,
        effective_from: null,
      },
    });
  });
});
