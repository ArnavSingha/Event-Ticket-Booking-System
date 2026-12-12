import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Navbar } from '../Navbar';
import { getCategoryMeta } from '../../utils/categoryMeta';
import { ConfirmActionButton } from './ConfirmActionButton';
import { CopyCodeButton } from './CopyCodeButton';
import { TicketBarcode } from './TicketBarcode';

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Maya Patel', email: 'maya@example.com', role: 'USER' },
    logout: vi.fn(),
  }),
}));

describe('Slice 2 UI Primitives & Navigation', () => {
  it('maps every EventCategory uniformly via getCategoryMeta', () => {
    const categories = ['CONCERT', 'CONFERENCE', 'WORKSHOP', 'SPORTS', 'THEATER', 'OTHER'] as const;
    for (const cat of categories) {
      const meta = getCategoryMeta(cat);
      expect(meta.label.length).toBeGreaterThan(2);
      expect(meta.accentVar).toMatch(/^var\(--cat-/);
      expect(meta.tintVar).toMatch(/^var\(--cat-/);
    }
  });

  it('copies codes to clipboard and announces Copied feedback', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(<CopyCodeButton value="EVT-ABCD1234" label="Copy booking code" />);

    await user.click(screen.getByRole('button', { name: /copy booking code/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('EVT-ABCD1234'));
    expect(screen.getByText('Copied')).toBeInTheDocument();
    expect(screen.getByText(/copied to clipboard/i)).toBeInTheDocument();
  });

  it('requires two-step confirmation before triggering ConfirmActionButton onConfirm', async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(
      <ConfirmActionButton
        idleLabel="Cancel Booking"
        confirmLabel="Confirm Cancel"
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cancel Booking' }));
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByRole('button', { name: 'Cancel Booking' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel Booking' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Cancel' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders deterministic TicketBarcode bars and accessible Navbar mobile toggle', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <TicketBarcode code="EVT-SYNTH-2027" />
        <Navbar />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText(/ticket barcode for evt-synth-2027/i)).toBeInTheDocument();
    expect(screen.getByText(/maya patel/i)).toBeInTheDocument();

    const menuToggle = screen.getByRole('button', { name: /toggle navigation menu/i });
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
  });
});
