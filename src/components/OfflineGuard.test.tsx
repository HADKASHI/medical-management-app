import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnswerBanners, NeedsConnection } from './OfflineGuard';

let answers: { unsent: unknown[]; messages: unknown[] };
vi.mock('@/features/doses/answers', () => ({ useAnswers: () => answers }));

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
}

function renderScreen() {
  render(
    <MemoryRouter>
      <AnswerBanners />
      <NeedsConnection>
        <button>Save</button>
        <a href="/stock">Stock</a>
      </NeedsConnection>
      <button>Taken</button>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  answers = { unsent: [], messages: [] };
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('offline', () => {
  it('shows no banner and leaves everything enabled while online', () => {
    setOnline(true);
    renderScreen();

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('disables what needs a connection, but not Dose logging or links', () => {
    setOnline(false);
    renderScreen();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Offline: showing saved data. You can still log Doses.',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Taken' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Stock' })).toBeInTheDocument();
  });

  it('says how many Doses are waiting to send', () => {
    setOnline(false);
    answers.unsent = [{}, {}];
    renderScreen();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Offline: you can still log Doses. 2 waiting to send.',
    );
  });

  it('follows the connection as it drops and comes back', () => {
    setOnline(true);
    renderScreen();

    setOnline(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('links to messages about sent Doses from every screen', () => {
    setOnline(true);
    answers.messages = [{}];
    renderScreen();

    expect(screen.getByRole('link', { name: /1 Dose needs your attention/ })).toHaveAttribute(
      'href',
      '/due-doses',
    );
  });
});
