import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';

import { SystemService } from '../../api';

/**
 * F-001 placeholder page: proves the contract-first chain end to end by calling
 * GET /api/v1/system/info through the generated client and showing name + version.
 * Plain text on purpose (no i18n/layout until F-003).
 */
@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent {
  private readonly systemApi = inject(SystemService);

  protected readonly systemInfo = rxResource({
    stream: () => this.systemApi.getSystemInfo(),
  });
}
