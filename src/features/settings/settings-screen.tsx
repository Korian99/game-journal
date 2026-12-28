import { useState, type ComponentProps } from "react";
import { SteamHoursPanel } from "@/features/steam-hours/steam-hours-panel";
import { FriendsSettings } from "@/features/friends/friends-settings";
import { AdminInvite } from "./admin-invite";
import { BackupStatus } from "./backup-status";
import { DataCheckPanel } from "./data-check-panel";
import { DriveBackupPanel } from "./drive-backup-panel";
import { ImportExportPanel } from "./import-export-panel";
import { NotificationSettings } from "./notification-settings";
import { RecentNotificationsPanel } from "./recent-notifications-panel";
import { ScoringGuide } from "./scoring-guide-panel";
import { SettingsModule } from "./settings-module";
import { ThemeSettings } from "./theme-settings";
import { TrashPanel } from "./trash-panel";

export function SettingsScreenHeader() {
  return (
    <div className="page-heading">
      <div>
        <h1>
          Configuración<span className="accent">.</span>
        </h1>
      </div>
    </div>
  );
}

export function SettingsScreen({
  online,
  isAdmin,
  dataChecks,
  importExport,
  steamHours,
  recentNotifications,
  onNotificationSettingsChanged,
  onTrashChanged,
  onInviteError,
  appearance,
  friends,
}: {
  online: boolean;
  isAdmin: boolean;
  dataChecks: Omit<ComponentProps<typeof DataCheckPanel>, "online">;
  importExport: ComponentProps<typeof ImportExportPanel>;
  steamHours: ComponentProps<typeof SteamHoursPanel>;
  recentNotifications: ComponentProps<typeof RecentNotificationsPanel>;
  onNotificationSettingsChanged: () => void;
  onTrashChanged: () => Promise<void>;
  onInviteError: (message: string) => void;
  appearance: ComponentProps<typeof ThemeSettings>;
  friends: Omit<ComponentProps<typeof FriendsSettings>, "online" | "isAdmin">;
}) {
  const [guideDirty, setGuideDirty] = useState(false);
  return (
    <div className="settings-groups">
      <section className="settings-group" aria-labelledby="settings-appearance-title">
        <div className="settings-group-heading">
          <p className="eyebrow">LECTURA</p>
          <h2 id="settings-appearance-title">Apariencia y preferencias</h2>
        </div>
        <div className="settings-grid">
          <ThemeSettings {...appearance} />
          <SettingsModule id="notifications" title="Avisos y alertas">
            <NotificationSettings onChanged={onNotificationSettingsChanged} />
          </SettingsModule>
        </div>
      </section>
      <section className="settings-group" id="settings-friends" aria-labelledby="settings-friends-title">
        <div className="settings-group-heading">
          <p className="eyebrow">SOCIAL</p>
          <h2 id="settings-friends-title">Amigos</h2>
        </div>
        <div className="settings-grid">
          <FriendsSettings {...friends} online={online} isAdmin={isAdmin} />
        </div>
      </section>
      {online && (
        <section className="settings-group" aria-labelledby="settings-backup-title">
          <div className="settings-group-heading">
            <p className="eyebrow">COPIAS</p>
            <h2 id="settings-backup-title">Respaldos</h2>
          </div>
          <div className="settings-grid">
            <BackupStatus details />
            {isAdmin && <DriveBackupPanel details />}
          </div>
        </section>
      )}
      <section className="settings-group" aria-labelledby="settings-data-title">
        <div className="settings-group-heading">
          <p className="eyebrow">ARCHIVO</p>
          <h2 id="settings-data-title">Datos y biblioteca</h2>
        </div>
        <div className="settings-grid">
          <DataCheckPanel {...dataChecks} online={online} />
          <TrashPanel onChanged={onTrashChanged} />
          <ImportExportPanel {...importExport} />
          {isAdmin && <SteamHoursPanel {...steamHours} />}
        </div>
      </section>
      <section className="settings-group" aria-labelledby="settings-activity-title">
        <div className="settings-group-heading">
          <p className="eyebrow">SEGUIMIENTO</p>
          <h2 id="settings-activity-title">Actividad y referencias</h2>
        </div>
        <div className="settings-grid">
          <SettingsModule
            id="scoring-guide"
            title="Guía de reseñas"
            note={guideDirty ? "Sin guardar" : undefined}
          >
            <ScoringGuide showTitle={false} onDirtyChange={setGuideDirty} />
          </SettingsModule>
          {isAdmin && (
            <SettingsModule id="invites" title="Invitaciones privadas">
              <p>Acceso solo por invitación.</p>
              <AdminInvite onError={onInviteError} />
            </SettingsModule>
          )}
          <RecentNotificationsPanel {...recentNotifications} />
        </div>
      </section>
    </div>
  );
}
