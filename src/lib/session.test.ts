import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';
import { describe, expect, it, vi } from 'vitest';
import { createQueryCachePersister, signOut } from './session';

function fakeAuth() {
  const calls: Array<{ scope?: string } | undefined> = [];
  return {
    calls,
    signOut: async (options?: { scope?: 'global' | 'local' | 'others' }) => {
      calls.push(options);
      return { error: null };
    },
  };
}

function fakePush(calls: string[] = []) {
  return {
    calls,
    removeThisDevice: async () => void calls.push('removeThisDevice'),
    removeAll: async () => void calls.push('removeAll'),
  };
}

const answers = { clear: vi.fn(async () => {}) };

describe('signOut', () => {
  it('forgets Dose Answers saved on the device while the owner is still known', async () => {
    const order: string[] = [];
    await signOut({
      auth: {
        signOut: async () => {
          order.push('auth.signOut');
          return { error: null };
        },
      },
      queryClient: new QueryClient(),
      persister: createQueryCachePersister('test-answers'),
      push: fakePush(),
      answers: { clear: async () => void order.push('answers.clear') },
    });

    expect(order).toEqual(['answers.clear', 'auth.signOut']);
  });

  it('sign-out clears the persisted query cache', async () => {
    const persister = createQueryCachePersister('test-sign-out');
    const queryClient = new QueryClient();
    queryClient.setQueryData(['stock_items'], [{ name: 'Medication A', quantity: 30 }]);
    await persistQueryClientSave({ queryClient, persister });

    await signOut({ auth: fakeAuth(), queryClient, persister, push: fakePush(), answers });

    const nextStart = new QueryClient();
    await persistQueryClientRestore({ queryClient: nextStart, persister });
    expect(nextStart.getQueryData(['stock_items'])).toBeUndefined();
    expect(queryClient.getQueryData(['stock_items'])).toBeUndefined();
  });

  it('"sign out everywhere" signs out globally and clears the persisted query cache', async () => {
    const persister = createQueryCachePersister('test-sign-out-everywhere');
    const queryClient = new QueryClient();
    queryClient.setQueryData(['stock_items'], [{ name: 'Medication A', quantity: 30 }]);
    await persistQueryClientSave({ queryClient, persister });
    const auth = fakeAuth();

    await signOut(
      { auth, queryClient, persister, push: fakePush(), answers },
      { everywhere: true },
    );

    expect(auth.calls).toEqual([{ scope: 'global' }]);
    const nextStart = new QueryClient();
    await persistQueryClientRestore({ queryClient: nextStart, persister });
    expect(nextStart.getQueryData(['stock_items'])).toBeUndefined();
  });

  it("sign-out deletes this device's push subscription while still signed in", async () => {
    const calls: string[] = [];
    const auth = {
      signOut: async () => {
        calls.push('auth.signOut');
        return { error: null };
      },
    };

    await signOut({
      auth,
      queryClient: new QueryClient(),
      persister: createQueryCachePersister('test-push'),
      push: fakePush(calls),
      answers,
    });

    expect(calls).toEqual(['removeThisDevice', 'auth.signOut']);
  });

  it('"sign out everywhere" deletes every push subscription', async () => {
    const push = fakePush();

    await signOut(
      {
        auth: fakeAuth(),
        queryClient: new QueryClient(),
        persister: createQueryCachePersister('test-push-everywhere'),
        push,
        answers,
      },
      { everywhere: true },
    );

    expect(push.calls).toEqual(['removeAll']);
  });

  it('still signs out when removing the push subscription fails', async () => {
    const auth = fakeAuth();
    const push = {
      removeThisDevice: async () => {
        throw new Error('offline');
      },
      removeAll: async () => {},
    };

    await signOut({
      auth,
      queryClient: new QueryClient(),
      persister: createQueryCachePersister('test-push-offline'),
      push,
      answers,
    });

    expect(auth.calls).toEqual([{ scope: 'local' }]);
  });
});
