import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// jsdom kennt kein Layout und deshalb kein scrollIntoView.
Element.prototype.scrollIntoView = () => undefined;
