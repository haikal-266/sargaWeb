import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Membership, WatermarkedDocumentOutput } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { MembershipService, resolveDocumentUrl } from '../../core/services/membership.service';
import { AlertComponent } from '../../shared/alert/alert.component';
import { IdWatermarkCanvasComponent } from '../../shared/components/id-watermark-canvas/id-watermark-canvas.component';
import { CustomSelectComponent, SelectOption } from '../../shared/custom-select/custom-select.component';
import { ToastService } from '../../shared/toast/toast.service';
import { focusFirstInvalid } from '../../shared/utils/form-focus';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    AlertComponent,
    CustomSelectComponent,
    IdWatermarkCanvasComponent
  ],
  styleUrls: ['../../shared/styles/support-page.css'],
  styles: [`
    .doc-frame { background: var(--color-paper-2); border: 1px solid var(--color-rule); border-radius: 10px; padding: 0.5rem; max-height: 55dvh; overflow: auto; }
    .doc-frame img { display: block; max-width: 100%; height: auto; margin: 0 auto; border-radius: 6px; }
    .org-row-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .section-head h2 { font-size: 1.15rem; margin: 0 0 0.25rem; }
    .section-head p { margin: 0 0 0.75rem; font-size: 0.85rem; color: var(--color-muted); }
    .section-rule { margin-top: 2rem; padding-top: 1.5rem; border-top: 1px solid var(--color-rule); }
    .doc-section-box { margin-top: 1.15rem; padding-top: 1rem; border-top: 1px solid var(--color-rule); }
    .doc-section-title { font-size: 0.92rem; font-weight: 700; margin: 0 0 0.25rem; color: var(--color-ink); }
    .doc-section-sub { font-size: 0.8rem; color: var(--color-muted); margin: 0 0 0.85rem; }
  `],
  template: `
    <div class="page">
      <a routerLink="/" class="back-link"><span aria-hidden="true">←</span> Kembali ke Beranda</a>

      <header class="page-head">
        <div>
          <span class="kicker">Akun</span>
          <h1 class="page-title">Profil dan keamanan akun</h1>
          <p class="page-lede">Kelola identitas akun, dokumen verifikasi, keanggotaan, dan kata sandi Anda.</p>
        </div>
      </header>

      <app-alert *ngIf="!user()" kind="warning" title="Sesi belum dimuat"
        message="Data profil belum tersedia. Muat ulang halaman atau masuk kembali." />

      <ng-container *ngIf="user() as me">
        <div class="grid-2">
          <section class="panel" aria-labelledby="profile-title">
            <div class="person stack-gap">
              <span class="avatar" aria-hidden="true">{{ initials(me.fullName) }}</span>
              <div>
                <h2 id="profile-title" class="person-name">
                  {{ me.fullName }}
                  <span *ngIf="me.isPlatformAdmin" class="badge badge-admin" style="margin-left:0.35rem">Admin Platform</span>
                </h2>
                <span class="person-sub">{{ me.waNumber }}</span>
              </div>
            </div>
            <dl class="profile-list">
              <div class="profile-row"><dt>Alamat / Unit</dt><dd>{{ me.address || active()?.address || 'Belum diisi' }}</dd></div>
              <div class="profile-row"><dt>Organisasi aktif</dt><dd>{{ active()?.organization?.name || '—' }}</dd></div>
              <div class="profile-row"><dt>Peran</dt><dd>{{ roleLabel(active()) }}</dd></div>
              <div class="profile-row"><dt>Jabatan</dt><dd>{{ active()?.position || '—' }}</dd></div>
              <div class="profile-row"><dt>Status</dt>
                <dd><span class="badge" [ngClass]="statusClass(active()?.status)">{{ statusLabel(active()?.status) }}</span></dd>
              </div>
            </dl>
            <div class="head-actions" style="margin-top:1.15rem">
              <button type="button" class="btn btn-primary btn-sm" (click)="openEditModal()">
                Ubah identitas
              </button>
              <button type="button" class="btn btn-secondary btn-sm" (click)="openMyDocModal()" [disabled]="!active()">
                Dokumen saya
              </button>
              <button type="button" class="btn btn-secondary btn-sm" (click)="logout()">Keluar</button>
            </div>
          </section>

          <section class="panel" aria-labelledby="pwd-title">
            <h2 id="pwd-title" class="panel-title">Ubah kata sandi</h2>
            <form (ngSubmit)="submitPassword()" novalidate>
              <div class="field">
                <label for="pwd-current">Kata sandi saat ini</label>
                <input id="pwd-current" name="current" type="password" autocomplete="current-password"
                  [(ngModel)]="pwd.current" [class.invalid]="submitted && errors.current" />
                <p class="field-error" *ngIf="submitted && errors.current">{{ errors.current }}</p>
              </div>
              <div class="field">
                <label for="pwd-new">Kata sandi baru</label>
                <input id="pwd-new" name="next" type="password" autocomplete="new-password"
                  [(ngModel)]="pwd.next" [class.invalid]="submitted && errors.next" />
                <p class="field-error" *ngIf="submitted && errors.next">{{ errors.next }}</p>
              </div>
              <div class="field">
                <label for="pwd-confirm">Ulangi kata sandi baru</label>
                <input id="pwd-confirm" name="confirm" type="password" autocomplete="new-password"
                  [(ngModel)]="pwd.confirm" [class.invalid]="submitted && errors.confirm" />
                <p class="field-error" *ngIf="submitted && errors.confirm">{{ errors.confirm }}</p>
              </div>
              <button type="submit" class="btn btn-primary" [disabled]="savingPassword">
                {{ savingPassword ? 'Menyimpan...' : 'Simpan kata sandi' }}
              </button>
            </form>
          </section>
        </div>

        <section class="section-rule" aria-labelledby="org-title">
          <div class="section-head">
            <h2 id="org-title">Keanggotaan organisasi</h2>
            <p>Satu akun dapat terhubung ke beberapa organisasi dengan peran berbeda.</p>
          </div>
          <div class="panel" *ngIf="me.memberships?.length; else noMemberships">
            <div class="list-item" *ngFor="let m of me.memberships">
              <div>
                <span class="person-name">{{ m.organization?.name || 'Organisasi terdaftar' }}</span>
                <span class="person-sub">{{ roleLabel(m) }} · {{ m.position || 'Anggota' }}</span>
                <span class="person-sub" *ngIf="m.status === 'DITOLAK'" style="color:var(--color-rose-ink)">
                  Alasan ditolak: {{ m.rejectionReason || 'Pengurus belum menuliskan alasan penolakan.' }}
                </span>
              </div>
              <div class="org-row-actions">
                <span class="badge" [ngClass]="statusClass(m.status)">{{ statusLabel(m.status) }}</span>
                <span class="badge badge-admin" *ngIf="m.orgId === active()?.orgId">Aktif</span>
                <button type="button" class="btn btn-secondary btn-sm"
                  *ngIf="m.status === 'TERVERIFIKASI' && m.orgId !== active()?.orgId"
                  (click)="switchOrg(m)" [attr.aria-label]="'Pindah ke ' + (m.organization?.name || 'organisasi ini')">
                  Pindah ke sini
                </button>
                <a
                  *ngIf="m.status === 'DITOLAK'"
                  class="btn btn-primary btn-sm"
                  routerLink="/gabung"
                  [queryParams]="{ daftarUlang: m.orgId }"
                >
                  Daftar ulang
                </a>
              </div>
            </div>
          </div>
          <ng-template #noMemberships>
            <div class="empty-state"><p class="empty-title">Belum ada keanggotaan</p>
              <p class="empty-body">Daftar dengan kode undangan dari pengurus organisasi.</p></div>
          </ng-template>
        </section>
      </ng-container>

      <!-- Modal Dokumen Pendaftaran -->
      <div *ngIf="docModalOpen" class="modal-backdrop" (click)="onBackdropClick($event, 'doc')">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="profile-doc-title">
          <div class="modal-head">
            <h2 id="profile-doc-title">Dokumen identitas saya</h2>
            <button type="button" class="modal-close" aria-label="Tutup dialog" (click)="closeDoc()">✕</button>
          </div>
          <div class="modal-body">
            <ng-container *ngIf="active() as m">
              <p class="small muted" style="margin:0 0 .75rem">
                Dokumen yang dilampirkan pada keanggotaan {{ m.organization?.name || 'organisasi aktif' }}.
              </p>
              <div class="doc-frame" *ngIf="docImageUrl(m) as imgUrl; else noDoc">
                <img [src]="imgUrl" [alt]="'Dokumen pendaftaran ' + (user()?.fullName || '')" (error)="docImageFailed = true" />
              </div>
              <ng-template #noDoc>
                <div class="empty-state">
                  <p class="empty-title">Dokumen belum tersedia</p>
                  <p class="empty-body" style="margin-bottom:0.85rem">
                    Belum ada foto dokumen yang dilampirkan pada keanggotaan ini.
                  </p>
                  <button type="button" class="btn btn-primary btn-sm" (click)="switchToUploadDoc()">
                    Unggah dokumen identitas
                  </button>
                </div>
              </ng-template>
              <p class="small" style="margin:.75rem 0 0;overflow-wrap:anywhere" *ngIf="m.documentType || m.documentName">
                <strong>Jenis:</strong> {{ m.documentType || '—' }} · <strong>Berkas:</strong> {{ m.documentName || '—' }}
              </p>
            </ng-container>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeDoc()">Tutup</button>
            <button *ngIf="active() && docImageUrl(active()!)" type="button" class="btn btn-primary" (click)="switchToUploadDoc()">
              Perbarui dokumen
            </button>
          </div>
        </div>
      </div>

      <!-- Modal Ubah Identitas Akun -->
      <div *ngIf="editModalOpen" class="modal-backdrop" (click)="onBackdropClick($event, 'edit')">
        <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
          <div class="modal-head">
            <h2 id="edit-profile-title">Ubah identitas akun</h2>
            <button type="button" class="modal-close" aria-label="Tutup dialog" [disabled]="savingProfile" (click)="closeEditModal()">✕</button>
          </div>

          <form (ngSubmit)="submitProfile()" novalidate>
            <div class="modal-body">
              <app-alert *ngIf="profileError" kind="error" title="Gagal menyimpan identitas" [message]="profileError" style="display:block;margin-bottom:1rem" />

              <div class="form-grid two">
                <div class="field">
                  <label for="edit-full-name">Nama lengkap</label>
                  <input id="edit-full-name" name="fullName" type="text" class="form-input" autocomplete="name" required
                    [(ngModel)]="profileForm.fullName" [class.is-invalid]="!!profileErrors.fullName"
                    (ngModelChange)="profileErrors.fullName = ''; profileError = ''" />
                  <p class="field-error" *ngIf="profileErrors.fullName">{{ profileErrors.fullName }}</p>
                </div>

                <div class="field">
                  <label for="edit-wa-number">Nomor HP / WhatsApp</label>
                  <input id="edit-wa-number" name="waNumber" type="tel" inputmode="tel" class="form-input" autocomplete="tel" required
                    [(ngModel)]="profileForm.waNumber" [class.is-invalid]="!!profileErrors.waNumber"
                    (ngModelChange)="profileErrors.waNumber = ''; profileError = ''" />
                  <p class="field-error" *ngIf="profileErrors.waNumber">{{ profileErrors.waNumber }}</p>
                </div>
              </div>

              <div class="field">
                <label for="edit-address">Alamat / Divisi / Unit</label>
                <input id="edit-address" name="address" type="text" class="form-input" autocomplete="street-address"
                  placeholder="Contoh: Perum Graha Indah Blok C No. 12"
                  [(ngModel)]="profileForm.address" />
              </div>

              <div *ngIf="active() as activeMem" class="doc-section-box">
                <p class="doc-section-title">Dokumen identitas (opsional)</p>
                <p class="doc-section-sub">
                  Unggah atau perbarui foto KTP/KTA ber-watermark untuk keanggotaan di {{ activeMem.organization?.name || 'organisasi aktif' }}.
                </p>

                <div class="form-grid two">
                  <div class="field">
                    <label for="edit-doc-type">Jenis dokumen</label>
                    <app-select
                      id="edit-doc-type"
                      name="documentType"
                      [options]="docTypeOptions"
                      [(ngModel)]="profileForm.documentType"
                    />
                  </div>
                  <div class="field">
                    <label for="edit-doc-note">Catatan dokumen (opsional)</label>
                    <input id="edit-doc-note" name="documentNote" type="text" class="form-input"
                      placeholder="Contoh: Kartu identitas pengurus"
                      [(ngModel)]="profileForm.documentNote" />
                  </div>
                </div>

                <app-id-watermark-canvas
                  [organizationName]="activeMem.organization?.name || 'Organisasi SARGA'"
                  [documentType]="profileForm.documentType"
                  [picName]="user()?.fullName || 'Pengurus Organisasi'"
                  [picContact]="activeMem.organization?.contact || user()?.waNumber || ''"
                  [picPosition]="activeMem.position || 'Pengurus'"
                  (processed)="onDocumentProcessed($event)"
                  (documentCleared)="onDocumentCleared()"
                />
              </div>
            </div>

            <div class="modal-actions">
              <button type="button" class="btn btn-secondary" [disabled]="savingProfile" (click)="closeEditModal()">Batal</button>
              <button type="submit" class="btn btn-primary" [disabled]="savingProfile">
                {{ savingProfile ? 'Menyimpan...' : 'Simpan identitas' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `
})
export class ProfileComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly membershipService = inject(MembershipService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly http = inject(HttpClient);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly user = this.auth.currentUser;
  readonly active = this.auth.activeMembership;
  readonly docTypeOptions: ReadonlyArray<SelectOption> = [
    { value: 'KTP', label: 'KTP (Kartu Tanda Penduduk)' },
    { value: 'KTA', label: 'KTA (Kartu Tanda Anggota)' },
    { value: 'SIM / Lainnya', label: 'SIM / Dokumen Resmi Lainnya' }
  ];

  pwd = { current: '', next: '', confirm: '' };
  submitted = false;
  savingPassword = false;

  docModalOpen = false;
  docImageFailed = false;

  editModalOpen = false;
  savingProfile = false;
  profileError = '';
  profileForm = {
    fullName: '',
    waNumber: '',
    address: '',
    documentType: 'KTP',
    documentName: '',
    documentNote: ''
  };
  profileErrors = { fullName: '', waNumber: '' };
  private preparedDoc: WatermarkedDocumentOutput | null = null;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editModalOpen && !this.savingProfile) {
      this.closeEditModal();
    } else if (this.docModalOpen) {
      this.closeDoc();
    }
  }

  ngOnDestroy(): void {
    document.body.classList.remove('modal-open');
  }

  get errors(): { current: string | null; next: string | null; confirm: string | null } {
    return {
      current: this.pwd.current ? null : 'Kata sandi saat ini wajib diisi.',
      next: this.pwd.next.length >= 6 ? null : 'Kata sandi baru minimal 6 karakter.',
      confirm: this.pwd.confirm && this.pwd.next === this.pwd.confirm ? null : 'Ulangi kata sandi baru dengan tepat.'
    };
  }

  openEditModal(): void {
    const me = this.user();
    const act = this.active();
    this.profileError = '';
    this.profileErrors = { fullName: '', waNumber: '' };
    this.preparedDoc = null;
    this.profileForm = {
      fullName: me?.fullName || '',
      waNumber: me?.waNumber || '',
      address: me?.address || act?.address || '',
      documentType: act?.documentType || 'KTP',
      documentName: act?.documentName || '',
      documentNote: act?.documentNote || ''
    };
    this.editModalOpen = true;
    document.body.classList.add('modal-open');
  }

  closeEditModal(): void {
    if (this.savingProfile) return;
    this.editModalOpen = false;
    this.preparedDoc = null;
    document.body.classList.remove('modal-open');
  }

  switchToUploadDoc(): void {
    this.closeDoc();
    this.openEditModal();
  }

  onDocumentProcessed(doc: WatermarkedDocumentOutput): void {
    this.preparedDoc = doc;
    this.profileForm.documentType = doc.documentType;
    this.profileForm.documentName = doc.fileName;
  }

  onDocumentCleared(): void {
    this.preparedDoc = null;
  }

  submitProfile(): void {
    if (this.savingProfile) return;
    const fullName = this.profileForm.fullName.trim();
    const waNumber = this.profileForm.waNumber.trim();
    this.profileErrors = {
      fullName: fullName.length >= 2 ? '' : 'Nama lengkap minimal 2 karakter.',
      waNumber: waNumber.length >= 6 ? '' : 'Nomor WhatsApp minimal 6 karakter.'
    };
    if (this.profileErrors.fullName || this.profileErrors.waNumber) {
      focusFirstInvalid(this.hostEl.nativeElement);
      return;
    }

    this.savingProfile = true;
    this.profileError = '';

    this.auth.updateProfile({
      fullName,
      waNumber,
      address: this.profileForm.address.trim(),
      documentType: this.profileForm.documentType,
      documentName: this.preparedDoc?.fileName || this.profileForm.documentName || undefined,
      documentNote: this.profileForm.documentNote.trim(),
      documentFile: this.preparedDoc?.file
    }).subscribe({
      next: (res) => {
        this.savingProfile = false;
        const activeMem = this.active();
        if (this.preparedDoc && activeMem) {
          this.membershipService.saveDocumentPreview(activeMem.id, {
            documentType: this.profileForm.documentType,
            documentName: this.preparedDoc.fileName,
            documentUrl: activeMem.documentUrl || this.preparedDoc.dataUrl,
            documentNote: this.profileForm.documentNote.trim() || undefined,
            watermarkSummary: this.preparedDoc.watermarkSummary,
            fingerprint: this.preparedDoc.fingerprint,
            savedAt: new Date().toISOString()
          });
        }
        this.closeEditModal();
        this.toast.show(res.message || 'Identitas akun berhasil diperbarui.', 'success');
      },
      error: (err: HttpErrorResponse) => {
        this.savingProfile = false;
        this.profileError = err.error?.message || 'Gagal memperbarui identitas akun.';
      }
    });
  }

  submitPassword(): void {
    this.submitted = true;
    const e = this.errors;
    if (e.current || e.next || e.confirm) {
      focusFirstInvalid(this.hostEl.nativeElement);
      return;
    }
    if (this.savingPassword) return;

    this.savingPassword = true;
    this.http.put<{ success: boolean; message: string }>(`${environment.apiUrl}/auth/password`, {
      currentPassword: this.pwd.current,
      newPassword: this.pwd.next
    }).subscribe({
      next: (res) => {
        this.savingPassword = false;
        this.submitted = false;
        this.pwd = { current: '', next: '', confirm: '' };
        this.toast.show(res.message || 'Kata sandi berhasil diperbarui.', 'success');
      },
      error: (err) => {
        this.savingPassword = false;
        this.toast.show(err.error?.message || 'Gagal mengubah kata sandi.', 'error');
      }
    });
  }

  initials(name?: string): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  roleLabel(m: Membership | null | undefined): string {
    if (!m) return '—';
    return m.role === 'ADMIN' ? 'Pengurus' : 'Anggota';
  }

  statusLabel(status?: string): string {
    switch (status) {
      case 'TERVERIFIKASI': return 'Terverifikasi';
      case 'MENUNGGU_VERIFIKASI': return 'Menunggu verifikasi';
      case 'DITOLAK': return 'Ditolak';
      default: return '—';
    }
  }

  statusClass(status?: string): string {
    return status === 'TERVERIFIKASI' ? 'badge-ok' : status === 'DITOLAK' ? 'badge-danger' : 'badge-warn';
  }

  switchOrg(m: Membership): void {
    this.auth.setActiveOrg(m.orgId);
    this.toast.show(`Organisasi aktif: ${m.organization?.name || 'Organisasi terdaftar'}.`, 'success');
  }

  docImageUrl(m: Membership): string | null {
    if (this.docImageFailed) return null;
    const cached = this.membershipService.getDocumentPreview(m.id, this.user()?.waNumber);
    return resolveDocumentUrl(m.documentUrl || cached?.documentUrl);
  }

  openMyDocModal(): void {
    this.docImageFailed = false;
    this.docModalOpen = true;
    document.body.classList.add('modal-open');
  }

  onBackdropClick(event: MouseEvent, which: 'doc' | 'edit'): void {
    if (event.target !== event.currentTarget) return;
    if (which === 'doc') {
      this.closeDoc();
    } else {
      this.closeEditModal();
    }
  }

  closeDoc(): void {
    this.docModalOpen = false;
    document.body.classList.remove('modal-open');
  }

  logout(): void {
    this.auth.logout();
    this.toast.show('Anda telah keluar dari akun.', 'info');
    this.router.navigate(['/auth/login']);
  }
}
