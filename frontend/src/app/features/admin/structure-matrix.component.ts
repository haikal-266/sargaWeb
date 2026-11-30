import { Component, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { OrganizationService } from '../../core/services/organization.service';
import { Role, StructureMember } from '../../core/models';
import { AlertComponent } from '../../shared/alert/alert.component';
import { CustomSelectComponent, SelectOption } from '../../shared/custom-select/custom-select.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { ToastService } from '../../shared/toast/toast.service';
import { focusFirstInvalid } from '../../shared/utils/form-focus';

interface MatrixRow {
  member: StructureMember;
  position: string;
  role: Role;
  originalPosition: string;
  originalRole: Role;
}

interface DivisionGroup {
  name: string;
  isCore: boolean;
  rows: MatrixRow[];
}

const CORE_LEADER_PATTERN = /^(ketua|pengurus utama|pengurus pertama)\b/i;

/** FE-FLP-04: Bagan & Penugasan Jabatan Pengurus (#/admin-bagan). */
@Component({
  selector: 'app-structure-matrix',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AlertComponent, CustomSelectComponent, IconComponent],
  styleUrls: ['../../shared/styles/support-page.css'],
  styles: [`
    .page-head {
      align-items: flex-start;
    }
    @media (min-width: 720px) {
      .page-head {
        align-items: flex-end;
      }
    }
    .summary-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 1.25rem;
      padding: 0.85rem 1.1rem;
      margin-bottom: 1rem;
      border: 1px solid var(--color-rule);
      border-radius: 12px;
      background: var(--color-paper-2);
      font-size: 0.84rem;
      color: var(--color-muted);
    }
    .summary-item {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
    }
    .summary-item strong {
      color: var(--color-ink);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .summary-sep {
      width: 1px;
      height: 14px;
      background: var(--color-rule);
    }
    .rule-banner {
      margin-bottom: 1.35rem;
    }
    .matrix-panel {
      padding: 0;
      overflow: hidden;
    }
    .matrix-panel.is-core-panel {
      border-color: var(--color-accent-border);
    }
    .group-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 1.05rem 1.35rem;
      border-bottom: 1px solid var(--color-rule);
      background: var(--color-paper-2);
    }
    .is-core-panel .group-head {
      background: #f4fbf9;
      border-bottom-color: #d6ece7;
    }
    .group-title-wrap {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 0;
    }
    .group-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      flex: none;
      border-radius: 9px;
      background: var(--color-paper);
      border: 1px solid var(--color-rule);
      color: var(--color-muted);
    }
    .is-core-panel .group-icon {
      background: var(--color-accent-soft);
      border-color: var(--color-accent-border);
      color: var(--color-accent-soft-ink);
    }
    .group-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 700;
      color: var(--color-ink);
      line-height: 1.25;
    }
    .group-sub {
      margin: 0.15rem 0 0;
      font-size: 0.78rem;
      color: var(--color-muted);
    }
    .matrix-col-head {
      display: none;
    }
    @media (min-width: 760px) {
      .matrix-col-head {
        display: grid;
        grid-template-columns: minmax(220px, 1.15fr) minmax(200px, 1fr) 232px;
        gap: 1rem;
        padding: 0.65rem 1.35rem;
        border-bottom: 1px solid var(--color-rule-2);
        background: var(--color-paper);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--color-muted);
      }
    }
    .row-card {
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.9rem;
      padding: 1.1rem 1.35rem;
      border-bottom: 1px solid var(--color-rule-2);
      border-left: 3px solid transparent;
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }
    .row-card:last-child {
      border-bottom: 0;
    }
    .row-card.changed {
      background: #f2fbf8;
      border-left-color: var(--color-accent);
    }
    @media (min-width: 760px) {
      .row-card {
        grid-template-columns: minmax(220px, 1.15fr) minmax(200px, 1fr) 232px;
        align-items: start;
        gap: 1rem;
      }
    }
    .person {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
    }
    @media (min-width: 760px) {
      .person {
        min-height: 44px;
      }
    }
    .person-info {
      min-width: 0;
    }
    .person-name-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.45rem;
    }
    .person-name {
      font-weight: 700;
      font-size: 0.95rem;
      color: var(--color-ink);
      overflow-wrap: anywhere;
    }
    .person-sub {
      display: block;
      margin-top: 0.1rem;
      font-size: 0.8rem;
      color: var(--color-muted);
      font-variant-numeric: tabular-nums;
    }
    .badge-core {
      background: #fef3c7;
      color: #78350f;
      border: 1px solid #f5d07a;
    }
    .badge-changed {
      background: var(--color-accent);
      color: #ffffff;
    }
    .matrix-field {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      margin: 0;
      min-width: 0;
    }
    .matrix-field + .matrix-field {
      margin-top: 0;
    }
    .mobile-field-label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--color-muted);
    }
    @media (min-width: 760px) {
      .mobile-field-label {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }
    }
    .position-input {
      width: 100%;
      min-height: 44px;
      height: 44px;
    }
    .role-locked {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      width: 100%;
      min-height: 44px;
      padding: 0.45rem 0.75rem;
      border: 1.5px solid #cbd5e1;
      border-radius: 10px;
      background: var(--color-paper-2);
      color: var(--color-ink-2);
      user-select: none;
    }
    .role-locked-main {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.9rem;
      font-weight: 700;
      color: var(--color-ink);
    }
    .role-locked-main app-icon {
      color: var(--color-muted);
    }
    .role-locked-tag {
      font-size: 0.7rem;
      font-weight: 600;
      padding: 0.14rem 0.45rem;
      border-radius: 999px;
      background: var(--color-paper);
      border: 1px solid var(--color-rule);
      color: var(--color-muted);
      white-space: nowrap;
    }
    .lock-note {
      margin: 0;
      font-size: 0.74rem;
      line-height: 1.35;
      color: var(--color-muted);
    }
    .save-bar-card {
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
      margin-top: 1.35rem;
      padding: 1rem 1.35rem;
      border: 1px solid var(--color-rule);
      border-radius: var(--radius-card);
      background: var(--color-paper);
      box-shadow: var(--shadow-subtle);
    }
    @media (min-width: 680px) {
      .save-bar-card {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
    }
    .save-status {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.85rem;
      color: var(--color-muted);
    }
    .save-status.has-changes {
      color: var(--color-accent-soft-ink);
      font-weight: 600;
    }
    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--color-rule-dark);
      opacity: 0.35;
      flex: none;
    }
    .save-status.has-changes .status-dot {
      background: var(--color-accent);
      opacity: 1;
    }
    .save-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem;
    }
    @media (max-width: 560px) {
      .save-actions {
        flex-direction: column-reverse;
        width: 100%;
      }
      .save-actions .btn {
        width: 100%;
      }
    }
  `],
  template: `
    <div class="page page-wide">
      <a routerLink="/struktur" class="back-link"><span aria-hidden="true">←</span> Lihat struktur</a>

      <header class="page-head">
        <div>
          <span class="kicker">Pengurus · Organisasi</span>
          <h1 class="page-title">Bagan dan peran</h1>
          <p class="page-lede" *ngIf="orgName">
            Atur jabatan dan hak akses peran anggota aktif di <strong>{{ orgName }}</strong>. Anggota biasa hanya dapat melihat hasil bagan.
          </p>
        </div>

        <div class="head-actions" *ngIf="activeOrgId && isAdmin">
          <a routerLink="/admin-anggota" class="btn btn-sm btn-secondary">Kelola anggota</a>
          <a routerLink="/admin-monitoring" class="btn btn-sm btn-secondary">Portal pengurus</a>
        </div>
      </header>

      <app-alert *ngIf="!activeOrgId" kind="info" title="Belum ada organisasi aktif"
        message="Pilih organisasi pada menu navigasi terlebih dahulu." />

      <app-alert *ngIf="activeOrgId && !isAdmin" kind="warning" title="Khusus pengurus"
        message="Halaman ini hanya untuk pengurus organisasi aktif." />

      <ng-container *ngIf="activeOrgId && isAdmin">
        <div *ngIf="!loading && !errorMessage && rows.length" class="summary-strip" aria-label="Ringkasan keanggotaan aktif">
          <span class="summary-item">
            <strong>{{ verifiedAdminCount }}</strong> Pengurus
          </span>
          <span class="summary-sep" aria-hidden="true"></span>
          <span class="summary-item">
            <strong>{{ rows.length - verifiedAdminCount }}</strong> Anggota umum
          </span>
          <span class="summary-sep" aria-hidden="true"></span>
          <span class="summary-item">
            <strong>{{ rows.length }}</strong> Total aktif
          </span>
        </div>

        <app-alert class="rule-banner" kind="info" title="Proteksi otoritas inti &amp; peran"
          message="Pengurus dapat membuka portal pengurus dan verifikasi. Otoritas inti, akun Anda sendiri, dan pengurus tunggal dikunci agar tidak dapat diturunkan menjadi anggota." />

        <app-alert *ngIf="errorMessage" kind="error" title="Gagal memuat bagan" [message]="errorMessage" />
        <div *ngIf="errorMessage" class="retry-wrapper">
          <button type="button" class="btn btn-secondary" (click)="load()">Coba lagi</button>
        </div>

        <div *ngIf="loading" class="loading-state" role="status" aria-live="polite">
          <div class="spinner" aria-hidden="true"></div><span>Memuat bagan organisasi...</span>
        </div>

        <form *ngIf="!loading && !errorMessage" (ngSubmit)="save()" novalidate [attr.aria-busy]="saving">
          <app-alert *ngIf="formError" class="stack-gap" kind="error" title="Bagan belum dapat disimpan" [message]="formError" />

          <section
            class="panel matrix-panel"
            [class.is-core-panel]="group.isCore"
            *ngFor="let group of groups"
            [attr.aria-label]="'Divisi ' + group.name"
          >
            <div class="group-head">
              <div class="group-title-wrap">
                <span class="group-icon" aria-hidden="true">
                  <app-icon [name]="group.isCore ? 'shield-check' : 'users'" [size]="18" />
                </span>
                <div>
                  <h2 class="group-title">{{ group.name }}</h2>
                  <p class="group-sub" *ngIf="group.isCore">
                    Pemegang mandat organisasi dan pengelola operasional aktif.
                  </p>
                </div>
              </div>
              <span class="badge" [class.badge-admin]="group.isCore">{{ group.rows.length }} orang</span>
            </div>

            <div class="matrix-col-head" aria-hidden="true">
              <span>Anggota</span>
              <span>Jabatan di bagan</span>
              <span>Hak akses &amp; peran</span>
            </div>

            <div class="row-card" *ngFor="let row of group.rows; trackBy: trackRow" [class.changed]="isChanged(row)">
              <div class="person">
                <span class="avatar" aria-hidden="true">{{ initials(row.member.fullName) }}</span>
                <div class="person-info">
                  <div class="person-name-row">
                    <span class="person-name">{{ row.member.fullName }}</span>
                    <span class="badge badge-admin" *ngIf="isSelf(row)">Anda</span>
                    <span class="badge badge-core" *ngIf="isCoreAuthority(row)">Otoritas inti</span>
                    <span class="badge badge-changed" *ngIf="isChanged(row)">Diubah</span>
                  </div>
                  <span class="person-sub">{{ row.member.waNumber }}</span>
                </div>
              </div>

              <div class="matrix-field field">
                <label class="mobile-field-label" [for]="'position-' + row.member.id">Jabatan di bagan</label>
                <input
                  class="position-input"
                  [id]="'position-' + row.member.id"
                  [name]="'position-' + row.member.id"
                  type="text"
                  maxlength="50"
                  placeholder="Contoh: Ketua, Sekretaris, Anggota"
                  [(ngModel)]="row.position"
                  [class.invalid]="submitted && positionError(row)"
                />
                <p class="field-error" *ngIf="submitted && positionError(row)">{{ positionError(row) }}</p>
              </div>

              <div class="matrix-field field">
                <label class="mobile-field-label" [for]="'role-' + row.member.id">Hak akses &amp; peran</label>
                <ng-container *ngIf="roleLockReason(row) as lockReason; else editableRole">
                  <div
                    class="role-locked"
                    [id]="'role-' + row.member.id"
                    role="status"
                    [attr.aria-label]="'Peran Pengurus terkunci (' + lockReason + ')'"
                    [title]="'Peran Pengurus tidak dapat diturunkan: ' + lockReason"
                  >
                    <span class="role-locked-main">
                      <app-icon name="lock" [size]="15" />
                      <span>Pengurus</span>
                    </span>
                    <span class="role-locked-tag">{{ lockReason }}</span>
                  </div>
                  <p class="lock-note">Peran tetap terkunci sebagai pengurus.</p>
                </ng-container>
                <ng-template #editableRole>
                  <app-select
                    [id]="'role-' + row.member.id"
                    [name]="'role-' + row.member.id"
                    [options]="roleOptions"
                    [(ngModel)]="row.role"
                  />
                </ng-template>
              </div>
            </div>
          </section>

          <div class="empty-state" *ngIf="!groups.length">
            <p class="empty-title">Belum ada anggota aktif</p>
            <p class="empty-body">Anggota yang sudah terverifikasi akan muncul di sini.</p>
          </div>

          <div class="save-bar-card" *ngIf="groups.length">
            <div class="save-status" [class.has-changes]="changedCount > 0">
              <span class="status-dot" aria-hidden="true"></span>
              <span>
                {{ changedCount > 0 ? changedCount + ' perubahan siap disimpan' : 'Belum ada perubahan pada bagan' }}
              </span>
            </div>
            <div class="save-actions">
              <button
                type="button"
                class="btn btn-secondary"
                (click)="reset()"
                [disabled]="saving || !changedCount"
              >
                Batalkan perubahan
              </button>
              <button
                type="submit"
                class="btn btn-primary"
                [disabled]="saving || !changedCount"
              >
                {{ saving ? 'Menyimpan...' : 'Simpan bagan' }}
              </button>
            </div>
          </div>
        </form>
      </ng-container>
    </div>
  `
})
export class StructureMatrixComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly orgService = inject(OrganizationService);
  private readonly toast = inject(ToastService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  rows: MatrixRow[] = [];
  groups: DivisionGroup[] = [];
  readonly roleOptions: ReadonlyArray<SelectOption> = [
    { value: 'ADMIN', label: 'Pengurus' },
    { value: 'ANGGOTA', label: 'Anggota' }
  ];

  orgName = '';
  loading = true;
  saving = false;
  submitted = false;
  errorMessage: string | null = null;
  formError: string | null = null;

  private sub?: Subscription;

  get isAdmin(): boolean {
    return this.auth.isAdmin();
  }

  get activeOrgId(): string | null {
    return this.auth.activeMembership()?.orgId || localStorage.getItem('sarga_active_org_id');
  }

  get changedCount(): number {
    return this.rows.filter((r) => this.isChanged(r)).length;
  }

  get verifiedAdminCount(): number {
    return this.rows.filter((r) => r.originalRole === 'ADMIN').length;
  }

  ngOnInit(): void {
    this.sub = this.auth.currentUser$.subscribe(() => this.load());
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  load(): void {
    const orgId = this.activeOrgId;
    if (!orgId || !this.isAdmin) {
      this.loading = false;
      return;
    }
    this.loading = true;
    this.errorMessage = null;
    this.orgService.getStructure(orgId).subscribe({
      next: (res) => {
        this.orgName = res.organization.name;
        this.rows = [...res.leaders, ...res.members].map((member) => ({
          member,
          position: member.position || '',
          role: member.role,
          originalPosition: member.position || '',
          originalRole: member.role
        }));
        this.buildGroups();
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = err?.error?.message || 'Tidak dapat memuat bagan organisasi saat ini.';
      }
    });
  }

  private buildGroups(): void {
    const map = new Map<string, MatrixRow[]>();
    for (const row of this.rows) {
      const key = row.member.division || (row.member.role === 'ADMIN' ? 'Pengurus Inti' : 'Anggota Umum');
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    // Pengurus Inti selalu di atas, sisanya urut abjad.
    this.groups = [...map.entries()]
      .map(([name, rows]) => ({ name, isCore: name === 'Pengurus Inti', rows }))
      .sort((a, b) => (a.isCore ? -1 : b.isCore ? 1 : a.name.localeCompare(b.name, 'id')));
  }

  isChanged(row: MatrixRow): boolean {
    return row.position.trim() !== row.originalPosition || row.role !== row.originalRole;
  }

  isSelf(row: MatrixRow): boolean {
    return row.member.userId === this.auth.currentUser()?.id;
  }

  isCoreAuthority(row: MatrixRow): boolean {
    return (
      !!row.member.isPlatformAdmin ||
      (row.originalRole === 'ADMIN' && CORE_LEADER_PATTERN.test(row.originalPosition.trim()))
    );
  }

  roleLockReason(row: MatrixRow): string | null {
    if (row.originalRole !== 'ADMIN') return null;
    if (row.member.isPlatformAdmin) return 'Otoritas inti';
    if (this.isSelf(row)) return 'Akun Anda';
    if (CORE_LEADER_PATTERN.test(row.originalPosition.trim()) && !this.auth.currentUser()?.isPlatformAdmin) {
      return 'Otoritas inti';
    }
    if (this.verifiedAdminCount <= 1) return 'Pengurus tunggal';
    return null;
  }

  positionError(row: MatrixRow): string | null {
    const len = row.position.trim().length;
    return len < 1 || len > 50 ? 'Jabatan harus 1 sampai 50 karakter.' : null;
  }

  reset(): void {
    this.rows.forEach((r) => {
      r.position = r.originalPosition;
      r.role = r.originalRole;
    });
    this.submitted = false;
    this.formError = null;
  }

  save(): void {
    this.submitted = true;
    this.formError = null;

    if (this.rows.some((r) => this.positionError(r))) {
      this.formError = 'Periksa kembali kolom jabatan yang bertanda kesalahan.';
      focusFirstInvalid(this.hostEl.nativeElement);
      return;
    }

    const lockedDowngrade = this.rows.find((r) => this.roleLockReason(r) && r.role === 'ANGGOTA');
    if (lockedDowngrade) {
      this.formError = 'Peran otoritas inti, akun Anda sendiri, dan pengurus tunggal tidak dapat diturunkan menjadi anggota.';
      return;
    }

    if (!this.rows.some((r) => r.role === 'ADMIN')) {
      this.formError = 'Minimal satu anggota harus menjadi pengurus.';
      return;
    }

    const self = this.rows.find((r) => this.isSelf(r));
    if (self && self.role === 'ANGGOTA' && self.originalRole === 'ADMIN') {
      this.formError = 'Anda tidak dapat menurunkan peran akun sendiri menjadi anggota.';
      return;
    }

    const changed = this.rows.filter((r) => this.isChanged(r));
    if (!changed.length || this.saving) return;

    this.saving = true;
    forkJoin(
      changed.map((r) => this.orgService.updateMembership(r.member.id, { role: r.role, position: r.position.trim() }))
    ).subscribe({
      next: () => {
        this.saving = false;
        this.submitted = false;
        this.toast.show('Bagan organisasi berhasil disimpan.', 'success');
        this.load();
      },
      error: (err) => {
        this.saving = false;
        // Sebagian perubahan mungkin sudah tersimpan: muat ulang agar tampilan sesuai server.
        this.formError = err?.error?.message || 'Bagan gagal disimpan. Sebagian perubahan mungkin sudah tersimpan.';
        this.load();
      }
    });
  }

  initials(name?: string): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  trackRow(_: number, row: MatrixRow): string {
    return row.member.id;
  }
}
