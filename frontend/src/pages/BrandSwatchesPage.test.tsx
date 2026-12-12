import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandSwatchesPage } from './BrandSwatchesPage';

describe('Brand Kit & Quiet Paper Swatches', () => {
  it('renders the brand swatch sheet with light-paper tokens, contrast badges, and control states', () => {
    render(<BrandSwatchesPage />);
    expect(screen.getByRole('heading', { name: /stagepass brand kit/i })).toBeInTheDocument();
    expect(screen.getByText(/#EFEEE9/i)).toBeInTheDocument();
    expect(screen.getByText(/#FBFBF9/i)).toBeInTheDocument();
    expect(screen.getByText(/#141416/i)).toBeInTheDocument();
    expect(screen.getByText(/#2B36FF/i)).toBeInTheDocument();
    expect(screen.getByText(/15\.84:1/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /primary action/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /disabled/i })).toBeDisabled();
  });
});
