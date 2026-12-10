import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn(), remove: vi.fn(), upload: vi.fn() }));
vi.mock('../../lib/merchandiseApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/merchandiseApi')>()),
  fetchAllMerchandise: mocks.fetch,
  saveMerchandiseProduct: mocks.save,
  deleteMerchandiseProduct: mocks.remove,
  uploadMerchandiseImage: mocks.upload,
}));
vi.mock('../../lib/supabaseClient', () => ({ supabase: {} }));
import { MerchandiseWorkspace } from './MerchandiseWorkspace';

const cap = {
  id: 'p1', slug: 'iderra-cap', name: 'iDerra Cap', description: '', category: 'Apparel', price: 150, currencyCode: 'SLE',
  imageUrls: [], inStock: true, featured: false, sortOrder: 0, contactWhatsapp: null, status: 'published', publishedAt: null, updatedAt: '',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockResolvedValue([cap]);
  mocks.save.mockImplementation(async (draft) => ({ ...cap, ...draft, id: 'p2' }));
});

it('creates a product with a generated link and a price', async () => {
  const user = userEvent.setup();
  render(<MerchandiseWorkspace />);
  await screen.findByText('iDerra Cap');
  await user.click(screen.getByRole('button', { name: 'Add product' }));
  await user.type(screen.getByLabelText('Name'), 'iDerra Tote Bag');
  expect(screen.getByLabelText(/Product link/)).toHaveValue('iderra-tote-bag');
  await user.type(screen.getByLabelText('Price'), '1,200');
  await user.selectOptions(screen.getByLabelText('Status'), 'published');
  await user.click(screen.getByRole('button', { name: 'Save product' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
    name: 'iDerra Tote Bag', slug: 'iderra-tote-bag', price: 1200, status: 'published',
  })));
  await screen.findByText('Saved "iDerra Tote Bag".');
});

it('leaves the price empty as price on request', async () => {
  const user = userEvent.setup();
  render(<MerchandiseWorkspace />);
  await screen.findByText('iDerra Cap');
  await user.click(screen.getByRole('button', { name: 'Edit iDerra Cap' }));
  await user.clear(screen.getByLabelText('Price'));
  await user.click(screen.getByRole('button', { name: 'Save product' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', price: null })));
});
