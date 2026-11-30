import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Organization } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { OrganizationService } from '../../core/services/organization.service';
import { AlertComponent } from '../../shared/alert/alert.component';
import { CustomSelectComponent, SelectOption } from '../../shared/custom-select/custom-select.component';
import { ToastService } from '../../shared/toast/toast.service';
import { focusFirstInvalid } from '../../shared/utils/form-focus';

type OrgStatusFilter = 'ALL' | 'Aktif' | 'Nonaktif';

@Component({
  selector: 'app-platform-directory',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AlertComponent, CustomSelectComponent],
  styleUrls: ['../../shared/styles/support-page.css'],
  styles: [`
    .directory-toolbar { display: flex; flex-direction: column; gap: 0.85rem; margin-bottom: 1.25rem; }
    @media (min-width: 720px) {
      .directory-toolbar { flex-direction: row; align-items: flex-end; justify-content: space-between; gap: 1rem; }
    }
    .directory-search { flex: 1 1 320px; max-width: 460px; margin-bottom: 0; }
    .directory-search input { width: 100%; }
    .org-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
    @media (min-width: 640px) { .org-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 960px) { .org-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    .org-card { display: flex; flex-direction: column; justify-content: space-between; gap: 1rem; background: var(--color-paper); border: 1px solid var(--color-rule); border-radius: 14px; padding: 1.25rem; box-shadow: var(--shadow-subtle); }
    .org-card:hover { border-color: var(--color-accent-border); }
    .org-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.65rem; }
    .org-name { font-size: 1.08rem; font-weight: 700; color: var(--color-ink); margin: 0 0 0.3rem; overflow-wrap: anywhere; }
    .org-invite { display: inline-block; font-family: var(--font-mono); font-size: 0.74rem; font-weight: 600; color: var(--color-accent-soft-ink); background: var(--color-accent-soft); border: 1px solid var(--color-accent-border); border-radius: 6px; padding: 0.15rem 0.45rem; margin-bottom: 0.75rem; }
    .org-meta-list { display: grid; gap: 0.5rem; margin: 0; padding-top: 0.75rem; border-top: 1px solid var(--color-rule-2); }
    .org-meta-list div { display: grid; gap: 0.1rem; }
    .org-meta-list dt { font-size: 0.72rem; font-weight: 600; color: var(--color-muted); }
    .org-meta-list dd { margin: 0; font-size: 0.86rem; color: var(--color-ink-2); overflow-wrap: anywhere; }
    .org-card-actions { display: flex; flex-wrap: wrap; gap: 0.45rem; padding-top: 0.75rem; border-top: 1px solid var(--color-rule-2); }
    .result-count { font-size: 0.82rem; color: var(--color-muted); margin: 0 0 0.85rem; }
    .uppercase-input { font-family: var(--font-mono); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
  `],
  template: `
    <div class="page page-wide">
      <a routerLink="/" class="back-link"><span aria-hidden="true">←</span> Kembali ke Beranda</a>

      <header class="page-head split">
        <div>
          <span class="kicker">Admin platform</span>
          <h1 class="page-title">Direktori organisasi</h1>
          <p class="page-lede">Kelola komunitas dan organisasi di platform SARGA, perbarui profil, atau buat komunitas baru.</p>
        </div>
        <div class="head-actions" *ngIf="isPlatformAdmin">
          <button type="button" class="btn btn-primary" (click)="openCreateModal()">
            + Buat komunitas baru
          </button>
        </div>
      </header>

      <app-alert *ngIf="!isPlatformAdmin" kind="warning" title="Khusus admin platform"
        message="Halaman ini hanya dapat dibuka oleh admin platform." />

      <ng-container *ngIf="isPlatformAdmin">
        <div class="stat-strip">
          <div class="stat">
            <span class="stat-value">{{ organizations.length }}</span>
            <span class="stat-label">Total komunitas</span>
          </div>
          <div class="stat">
            <span class="stat-value">{{ activeCount }}</span>
            <span class="stat-label">Aktif</span>
          </div>
          <div class="stat">
            <span class="stat-value">{{ totalMembers }}</span>
            <span class="stat-label">Total anggota</span>
          </div>
          <div class="stat">
            <span class="stat-value">{{ totalItems }}</span>
            <span class="stat-label">Total barang</span>
          </div>
        </div>

        <div class="directory-toolbar">
          <div class="field directory-search">
            <label for="directory-search">Cari organisasi</label>
            <input id="directory-search" name="q" type="search" class="form-input" autocomplete="off"
              placeholder="Cari nama, jenis, alamat, atau kode undangan" [(ngModel)]="query" />
          </div>

          <div class="chips" role="group" aria-label="Filter status organisasi">
            <button
              *ngFor="let tab of statusTabs"
              type="button"
              class="chip"
              [class.chip-active]="statusFilter === tab.key"
              (click)="statusFilter = tab.key"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <p class="result-count" role="status" aria-live="polite">
          Menampilkan {{ filtered.length }} dari {{ organizations.length }} organisasi
        </p>

        <div class="org-grid" *ngIf="filtered.length; else empty">
          <article class="org-card" *ngFor="let o of filtered; trackBy: trackOrg">
            <div>
              <div class="org-head">
                <span class="badge">{{ o.type || 'Organisasi' }}</span>
                <span class="badge" [ngClass]="o.status === 'Aktif' || o.status === 'AKTIF' ? 'badge-ok' : 'badge-warn'" *ngIf="o.status">
                  {{ o.status }}
                </span>
              </div>
              <h2 class="org-name">{{ o.name }}</h2>
              <span *ngIf="o.inviteCode" class="org-invite">Kode: {{ o.inviteCode }}</span>

              <dl class="org-meta-list">
                <div>
                  <dt>Alamat</dt>
                  <dd>{{ o.address && o.address !== '-' ? o.address : 'Alamat belum dilengkapi' }}</dd>
                </div>
                <div>
                  <dt>Kontak resmi</dt>
                  <dd>{{ o.contact || '—' }}</dd>
                </div>
                <div *ngIf="o._count">
                  <dt>Ringkasan</dt>
                  <dd>{{ o._count.memberships || 0 }} anggota · {{ o._count.items || 0 }} barang · {{ o._count.loans || 0 }} pinjaman</dd>
                </div>
              </dl>
            </div>

            <div class="org-card-actions">
              <button type="button" class="btn btn-primary btn-sm" (click)="openWorkspace(o)"
                [attr.aria-label]="'Buka ' + o.name">
                Buka
              </button>
              <button *ngIf="canEditOrg(o)" type="button" class="btn btn-secondary btn-sm" (click)="openEditOrgModal(o)"
                [attr.aria-label]="'Ubah info ' + o.name">
                Ubah info
              </button>
              <button type="button" class="btn btn-secondary btn-sm" (click)="manageStructure(o)"
                [attr.aria-label]="'Kelola bagan ' + o.name">
                Bagan
              </button>
            </div>
          </article>
        </div>

        <ng-template #empty>
          <div class="empty-state">
            <p class="empty-title">Organisasi tidak ditemukan</p>
            <p class="empty-body">Coba kata kunci lain atau buat komunitas baru.</p>
          </div>
        </ng-template>
      </ng-container>

      <!-- Modal Buat Komunitas Baru / Ubah Info Organisasi -->
      <div *ngIf="orgModalOpen" class="modal-backdrop" (click)="onBackdropClick($event)">
        <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="org-modal-title">
          <div class="modal-head">
            <h2 id="org-modal-title">{{ editingOrg ? 'Ubah info organisasi' : 'Buat komunitas baru' }}</h2>
            <button type="button" class="modal-close" aria-label="Tutup dialog" [disabled]="savingOrg" (click)="closeOrgModal()">✕</button>
          </div>

          <form (ngSubmit)="submitOrg()" novalidate>
            <div class="modal-body">
              <app-alert *ngIf="orgError" kind="error" title="Gagal menyimpan organisasi" [message]="orgError" style="display:block;margin-bottom:1rem" />

              <div class="form-grid two">
                <div class="field">
                  <label for="org-name-input">Nama komunitas / organisasi *</label>
                  <input id="org-name-input" name="name" type="text" class="form-input" required
                    placeholder="Contoh: Komunitas Taman Asri"
                    [(ngModel)]="orgForm.name" [class.is-invalid]="!!orgFieldErrors.name"
                    (ngModelChange)="orgFieldErrors.name = ''; orgError = ''" />
                  <p class="field-error" *ngIf="orgFieldErrors.name">{{ orgFieldErrors.name }}</p>
                </div>

                <div class="field">
                  <label for="org-type-input">Jenis organisasi *</label>
                  <app-select
                    id="org-type-input"
                    name="type"
                    [options]="orgTypeOptions"
                    [(ngModel)]="orgForm.type"
                  />
                </div>
              </div>

              <div class="field">
                <label for="org-address-input">Alamat *</label>
                <input id="org-address-input" name="address" type="text" class="form-input" required
                  placeholder="Contoh: Jl. Melati Blok B No. 4, Jakarta"
                  [(ngModel)]="orgForm.address" [class.is-invalid]="!!orgFieldErrors.address"
                  (ngModelChange)="orgFieldErrors.address = ''; orgError = ''" />
                <p class="field-error" *ngIf="orgFieldErrors.address">{{ orgFieldErrors.address }}</p>
              </div>

              <div class="form-grid two">
                <div class="field">
                  <label for="org-contact-input">Kontak / WhatsApp resmi *</label>
                  <input id="org-contact-input" name="contact" type="tel" inputmode="tel" class="form-input" required
                    placeholder="Contoh: 081234567890"
                    [(ngModel)]="orgForm.contact" [class.is-invalid]="!!orgFieldErrors.contact"
                    (ngModelChange)="orgFieldErrors.contact = ''; orgError = ''" />
                  <p class="field-error" *ngIf="orgFieldErrors.contact">{{ orgFieldErrors.contact }}</p>
                </div>

                <div class="field" *ngIf="!editingOrg">
                  <label for="org-invite-input">Kode undangan (opsional)</label>
                  <input id="org-invite-input" name="inviteCode" type="text" class="form-input uppercase-input"
                    placeholder="Otomatis jika dikosongkan"
                    [(ngModel)]="orgForm.inviteCode" (ngModelChange)="orgError = ''" />
                  <p class="field-hint">3–20 karakter huruf/angka untuk pendaftaran anggota baru.</p>
                </div>
              </div>

              <div class="field" *ngIf="!editingOrg">
                <label for="org-position-input">Jabatan Anda sebagai pengurus (opsional)</label>
                <input id="org-position-input" name="firstAdminPosition" type="text" class="form-input"
                  placeholder="Ketua / Pengurus Pertama"
                  [(ngModel)]="orgForm.firstAdminPosition" />
              </div>
            </div>

            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" [disabled]="savingOrg" (click)="closeOrgModal()">Batal</button>
              <button type="submit" class="btn btn-primary" [disabled]="savingOrg">
                {{ savingOrg ? 'Menyimpan...' : (editingOrg ? 'Simpan perubahan' : 'Buat komunitas') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `
})
export class PlatformDirectoryComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly orgService = inject(OrganizationService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly statusTabs: ReadonlyArray<{ key: OrgStatusFilter; label: string }> = [
    { key: 'ALL', label: 'Semua' },
    { key: 'Aktif', label: 'Aktif' },
    { key: 'Nonaktif', label: 'Nonaktif' }
  ];

  readonly orgTypeOptions: ReadonlyArray<SelectOption> = [
    { value: 'Komunitas', label: 'Komunitas' },
    { value: 'RT/RW', label: 'RT/RW' },
    { value: 'Kantor', label: 'Kantor' },
    { value: 'Sekolah', label: 'Sekolah' },
    { value: 'Lainnya', label: 'Lainnya' }
  ];

  query = '';
  statusFilter: OrgStatusFilter = 'ALL';
  platformOrgs: any[] = [];
  loading = false;

  orgModalOpen = false;
  savingOrg = false;
  editingOrg: any | null = null;
  orgError = '';
  orgForm = {
    name: '',
    type: 'Komunitas',
    address: '',
    contact: '',
    inviteCode: '',
    firstAdminPosition: ''
  };
  orgFieldErrors = { name: '', address: '', contact: '' };

  get isPlatformAdmin(): boolean {
    return !!this.auth.currentUser()?.isPlatformAdmin;
  }

  get organizations(): any[] {
    if (this.platformOrgs.length > 0) return this.platformOrgs;
    return (this.auth.currentUser()?.memberships ?? []).map(m => m.organization).filter(Boolean);
  }

  get activeCount(): number {
    return this.organizations.filter(o => o.status === 'Aktif' || o.status === 'AKTIF').length;
  }

  get totalMembers(): number {
    return this.organizations.reduce((acc, o) => acc + (o._count?.memberships || 0), 0);
  }

  get totalItems(): number {
    return this.organizations.reduce((acc, o) => acc + (o._count?.items || 0), 0);
  }

  get filtered(): any[] {
    const q = this.query.trim().toLowerCase();
    return this.organizations.filter((o) => {
      if (this.statusFilter !== 'ALL' && o.status !== this.statusFilter) return false;
      if (!q) return true;
      return [o.name, o.type, o.address, o.contact, o.inviteCode].some((v: string) =>
        (v || '').toLowerCase().includes(q)
      );
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.orgModalOpen && !this.savingOrg) {
      this.closeOrgModal();
    }
  }

  ngOnInit(): void {
    if (this.isPlatformAdmin) {
      this.loadPlatformOrganizations();
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('modal-open');
  }

  loadPlatformOrganizations(): void {
    this.loading = true;
    this.http.get<{ success: boolean; total: number; organizations: any[] }>(`${environment.apiUrl}/platform/organizations`)
      .subscribe({
        next: (res) => {
          this.loading = false;
          this.platformOrgs = res.organizations || [];
        },
        error: () => {
          this.loading = false;
        }
      });
  }

  canEditOrg(org: any): boolean {
    return (this.auth.currentUser()?.memberships || []).some(
      m => m.orgId === org.id && m.role === 'ADMIN' && m.status === 'TERVERIFIKASI'
    );
  }

  openCreateModal(): void {
    const user = this.auth.currentUser();
    this.editingOrg = null;
    this.orgError = '';
    this.orgFieldErrors = { name: '', address: '', contact: '' };
    this.orgForm = {
      name: '',
      type: 'Komunitas',
      address: '',
      contact: user?.waNumber || '',
      inviteCode: '',
      firstAdminPosition: ''
    };
    this.orgModalOpen = true;
    document.body.classList.add('modal-open');
  }

  openEditOrgModal(org: any): void {
    this.editingOrg = org;
    this.orgError = '';
    this.orgFieldErrors = { name: '', address: '', contact: '' };
    this.orgForm = {
      name: org.name || '',
      type: org.type || 'Komunitas',
      address: org.address && org.address !== '-' ? org.address : '',
      contact: org.contact || '',
      inviteCode: org.inviteCode || '',
      firstAdminPosition: ''
    };
    this.orgModalOpen = true;
    document.body.classList.add('modal-open');
  }

  closeOrgModal(): void {
    if (this.savingOrg) return;
    this.orgModalOpen = false;
    this.editingOrg = null;
    document.body.classList.remove('modal-open');
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget && !this.savingOrg) {
      this.closeOrgModal();
    }
  }

  submitOrg(): void {
    if (this.savingOrg) return;
    const name = this.orgForm.name.trim();
    const address = this.orgForm.address.trim();
    const contact = this.orgForm.contact.trim();

    this.orgFieldErrors = {
      name: name.length >= 3 && name.length <= 100 ? '' : 'Nama organisasi wajib diisi (3–100 karakter).',
      address: address.length >= 3 && address.length <= 255 ? '' : 'Alamat wajib diisi (3–255 karakter).',
      contact: contact.length >= 5 && contact.length <= 50 ? '' : 'Kontak wajib diisi (5–50 karakter).'
    };

    if (this.orgFieldErrors.name || this.orgFieldErrors.address || this.orgFieldErrors.contact) {
      focusFirstInvalid(this.hostEl.nativeElement);
      return;
    }

    this.savingOrg = true;
    this.orgError = '';

    if (this.editingOrg) {
      const targetId = this.editingOrg.id;
      this.orgService.updateOrganization(targetId, {
        name,
        type: this.orgForm.type,
        address,
        contact
      }).subscribe({
        next: (res) => {
          this.savingOrg = false;
          const updatedOrg: Organization = res.organization;
          this.platformOrgs = this.platformOrgs.map(o => (o.id === targetId ? { ...o, ...updatedOrg } : o));
          this.auth.updateOrganizationDetails(updatedOrg);
          this.closeOrgModal();
          this.toast.show(res.message || 'Profil organisasi berhasil diperbarui.', 'success');
        },
        error: (err: HttpErrorResponse) => {
          this.savingOrg = false;
          this.orgError = err.error?.message || 'Gagal memperbarui organisasi.';
        }
      });
      return;
    }

    const inviteCode = this.orgForm.inviteCode.trim().toUpperCase();
    const firstAdminPosition = this.orgForm.firstAdminPosition.trim();

    this.orgService.createPlatformOrganization({
      name,
      type: this.orgForm.type,
      address,
      contact,
      ...(inviteCode ? { inviteCode } : {}),
      ...(firstAdminPosition ? { firstAdminPosition } : {})
    }).subscribe({
      next: (res) => {
        this.savingOrg = false;
        this.auth.addServerMembership({ ...res.membership, organization: res.organization }, true);
        this.loadPlatformOrganizations();
        this.closeOrgModal();
        this.toast.show(
          `Komunitas "${res.organization.name}" berhasil dibuat (Kode: ${res.organization.inviteCode}).`,
          'success'
        );
      },
      error: (err: HttpErrorResponse) => {
        this.savingOrg = false;
        this.orgError = err.error?.message || 'Gagal membuat komunitas baru.';
      }
    });
  }

  openWorkspace(org: any): void {
    this.auth.setActiveOrg(org.id);
    this.toast.show(`Organisasi aktif: ${org.name}.`, 'info');
    this.router.navigate(['/katalog']);
  }

  manageStructure(org: any): void {
    this.auth.setActiveOrg(org.id);
    this.toast.show(`Mengelola ${org.name}.`, 'info');
    this.router.navigate(['/admin-bagan']);
  }

  trackOrg(_: number, org: any): string {
    return org.id;
  }
}
