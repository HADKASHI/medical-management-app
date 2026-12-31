import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StockItemForm } from './StockItemForm';
import type { StockItemValues } from './stockItems';

const supplyA: StockItemValues = {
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

  it('submits a supply with its Dose Schedule, and without the strength typed before switching Kind', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Supply A' } });
    fireEvent.change(screen.getByLabelText('Strength'), { target: { value: '50 mg' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'strip' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '12.5' } });
    fireEvent.change(screen.getByLabelText('Low-Stock Threshold'), { target: { value: '10' } });
    chooseDaily('08:00', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Supply A',
      kind: 'supply',
      strength: null,
      unit: 'strip',
      quantity: 12.5,
      low_stock_threshold: 10,
      pack_size: null,
      schedule: {
        pattern: 'daily',
        times: [{ time_of_day: '08:00', amount: 2 }],
        weekdays: null,
        interval_days: null,
        effective_from: null,
      },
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
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    expect(screen.getByLabelText('Pattern')).toHaveValue('');
    expect(screen.getByLabelText('Pattern')).toBeRequired();
    expect(screen.queryByLabelText('Time')).not.toBeInTheDocument();

    fillMedicationA();
    fireEvent.click(saveButton());

    // The browser's own validation stops it at the required Pattern field.
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Pattern')).toBeInvalid();

    fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'daily' } });

    expect(screen.getByLabelText('Pattern')).toBeValid();
    expect(screen.getByLabelText('Time')).toBeInTheDocument();
  });

  it('asks for a weekday before saving a Weekdays schedule', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fillMedicationA();
    fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'weekdays' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '08:00' } });
    fireEvent.click(saveButton());

    // The browser's own validation stops it at the first weekday, with the reason.
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Sun')).toBeInvalid();
    expect((screen.getByLabelText('Sun') as HTMLInputElement).validationMessage).toBe(
      'Pick at least one weekday.',
    );

    fireEvent.click(screen.getByLabelText('Mon'));
    expect(screen.getByLabelText('Sun')).toBeValid();
    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ schedule: expect.objectContaining({ weekdays: [1] }) }),
    );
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

  it('asks a new supply for its Dose Schedule too', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Supply A' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'strip' } });
    fireEvent.click(saveButton());

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Pattern')).toBeInvalid();
  });

  it('keeps the typed Dose Schedule when Kind is switched', () => {
    const onSubmit = vi.fn();
    render(<StockItemForm onSubmit={onSubmit} />);

    fillMedicationA();
    chooseDaily('20:00', '2');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'supply' } });
    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'supply',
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

  it.each([
    ['medication', 'Medication'],
    ['supply', 'Supply'],
  ] as const)('shows the Kind of an edited %s without letting it change', (kind, label) => {
    const onSubmit = vi.fn();
    render(<StockItemForm initial={{ ...supplyA, kind }} onSubmit={onSubmit} />);

    expect(screen.queryByLabelText('Kind')).not.toBeInTheDocument();
    expect(screen.getByText(`Kind: ${label}`)).toBeInTheDocument();

    fireEvent.click(saveButton());

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Supply A',
      strength: null,
      unit: 'strip',
      low_stock_threshold: 10,
      pack_size: null,
    });
  });
});
