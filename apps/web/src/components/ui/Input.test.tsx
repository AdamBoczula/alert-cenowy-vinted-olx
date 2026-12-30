import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Input } from './Input';

function getDescribedByElements(input: HTMLElement): (HTMLElement | null)[] {
  const describedBy = input.getAttribute('aria-describedby');
  if (!describedBy) {
    return [];
  }
  return describedBy.split(' ').map((id) => document.getElementById(id));
}

describe('Input', () => {
  it('links hint via aria-describedby without dangling ids', () => {
    render(<Input label="Hasło" hint="Od 8 do 128 znaków." />);

    const input = screen.getByLabelText('Hasło');
    const elements = getDescribedByElements(input);

    expect(elements).toHaveLength(1);
    expect(elements[0]).toHaveTextContent('Od 8 do 128 znaków.');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('links error via aria-describedby with aria-invalid and role alert', () => {
    render(<Input label="Adres e-mail" error="Podaj poprawny adres e-mail." />);

    const input = screen.getByLabelText('Adres e-mail');
    const elements = getDescribedByElements(input);

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(elements).toHaveLength(1);
    expect(elements[0]).toHaveAttribute('role', 'alert');
    expect(elements[0]).toHaveTextContent('Podaj poprawny adres e-mail.');
  });

  it('renders both hint and error when both are provided so aria-describedby has no dangling ids', () => {
    render(
      <Input
        label="Hasło"
        hint="Od 8 do 128 znaków."
        error="Hasło jest zbyt krótkie."
      />,
    );

    const input = screen.getByLabelText('Hasło');
    const elements = getDescribedByElements(input);

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(elements).toHaveLength(2);
    expect(elements[0]).toHaveTextContent('Od 8 do 128 znaków.');
    expect(elements[1]).toHaveTextContent('Hasło jest zbyt krótkie.');
    expect(elements[1]).toHaveAttribute('role', 'alert');
  });

  it('includes explicit focus-visible outline classes', () => {
    render(<Input label="Nazwa" />);
    const input = screen.getByLabelText('Nazwa');

    expect(input.className).toContain('focus-visible:outline-2');
    expect(input.className).toContain('focus-visible:outline-offset-2');
    expect(input.className).toContain('focus-visible:outline-blue-600');
  });
});
