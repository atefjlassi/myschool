import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { SystemInfo, SystemService } from '../../api';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  const info: SystemInfo = {
    name: 'myschool-backend',
    version: '0.1.0-SNAPSHOT',
    buildTime: '2026-12-03T12:00:00Z',
  };

  async function render(response: Observable<SystemInfo>) {
    const getSystemInfo = vi.fn(() => response);
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [{ provide: SystemService, useValue: { getSystemInfo } }],
    }).compileComponents();

    const fixture = TestBed.createComponent(HomeComponent);
    await fixture.whenStable();
    return { element: fixture.nativeElement as HTMLElement, getSystemInfo };
  }

  const text = (element: HTMLElement, testId: string) =>
    element.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim();

  it('shows the backend name and version from the generated client', async () => {
    const { element, getSystemInfo } = await render(of(info));

    expect(getSystemInfo).toHaveBeenCalledTimes(1);
    expect(text(element, 'system-info-name')).toBe('myschool-backend');
    expect(text(element, 'system-info-version')).toBe('0.1.0-SNAPSHOT');
    expect(element.querySelector('[data-testid="system-info-error"]')).toBeNull();
  });

  it('shows an error state when the backend call fails', async () => {
    const { element } = await render(throwError(() => new Error('connection refused')));

    expect(text(element, 'system-info-error')).toBe('Backend unavailable.');
    expect(element.querySelector('[data-testid="system-info"]')).toBeNull();
  });
});
