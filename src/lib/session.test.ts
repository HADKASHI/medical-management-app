import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';
import { describe, expect, it } from 'vitest';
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

describe('signOut', () => {
  it('sign-out clears the persisted query cache', async () => {
    const persister = createQueryCachePersister('test-sign-out');
    const queryClient = new QueryClient();
    queryClient.setQueryData(['stock_items'], [{ name: 'Medication A', quantity: 30 }]);
    await persistQueryClientSave({ queryClient, persister });

    await signOut({ auth: fakeAuth(), queryClient, persister, push: fakePush() });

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

    await signOut({ auth, queryClient, persister, push: fakePush() }, { everywhere: true });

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
    });

    expect(auth.calls).toEqual([{ scope: 'local' }]);
  });
});
