import { Feather } from '@expo/vector-icons';
import type { Worker } from '@workspace/api-client-react';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useFeedback } from '@/components/Feedback';
import { PhotoImage } from '@/components/PhotoImage';
import {
  Avatar,
  Button,
  Card,
  Empty,
  ErrorState,
  F,
  Field,
  ModeBadge,
  Pill,
  Row,
  Screen,
  SectionTitle,
  Sheet,
  SignedOutState,
  SkeletonBlock,
  Tap,
  go,
  serif,
} from '@/components/ui';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { usePhotoCapture } from '@/hooks/usePhotoCapture';
import { useMySalary, usePhotosData, usePhotoState, useTeamData } from '@/hooks/useShopData';
import { agoLabel, inr, photoStatusLabel, timeLabel } from '@/lib/shop';

export default function TeamScreen() {
  const s = useShop();
  if (s.needsLogin)
    return (
      <Screen title={s.role === 'owner' ? 'Team' : 'Shift'} right={<ModeBadge />}>
        <SignedOutState />
      </Screen>
    );
  return s.role === 'owner' ? <OwnerTeam /> : <MyShift />;
}

function OwnerTeam() {
  const s = useShop();
  const c = useColors();
  const { notify, confirm } = useFeedback();
  const team = useTeamData();
  const photos = usePhotosData();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Worker | null>(null);

  const rows = team.data ?? [];
  const active = rows.filter((r) => r.worker.active);
  const payout = active.reduce((a, r) => a + r.earned, 0);

  const toggle = async (w: Worker) => {
    const r = await confirm({
      title: w.active ? `Deactivate ${w.name}?` : `Reactivate ${w.name}?`,
      message: w.active ? 'They will no longer be able to sign in. Their past sales and shifts stay.' : 'They can sign in and clock in again.',
      confirmLabel: w.active ? 'Deactivate' : 'Reactivate',
      destructive: w.active,
    });
    if (r !== 'confirm') return;
    const res = await s.updateWorker(w.id, { active: !w.active });
    notify(res.message, res.ok ? 'success' : 'danger');
  };

  return (
    <Screen
      kicker={`${active.filter((r) => r.onShift).length} on shift · ${inr(payout)} pay today`}
      title="Team"
      right={<ModeBadge />}
      onRefresh={() => {
        team.refetch();
        photos.refetch();
      }}
      refreshing={team.refreshing}
      testID="team-owner"
    >
      <OwnerClock />
      <Button label="Add worker" icon="user-plus" onPress={() => setAdding(true)} testID="add-worker" />
      {team.loading ? (
        <SkeletonBlock />
      ) : team.error ? (
        <ErrorState message={team.error} onRetry={team.refetch} />
      ) : rows.length === 0 ? (
        <Empty icon="users" title="Running the counter alone?" body="Add workers to let them clock in with a photo and record their own sales." />
      ) : (
        rows.map((r) => (
          <Card key={r.worker.id} style={{ gap: 12, opacity: r.worker.active ? 1 : 0.7 }}>
            <Row>
              <Avatar name={r.worker.name} size={44} dim={!r.worker.active} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.s, fontSize: 16, color: c.foreground }}>{r.worker.name}</Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>@{r.worker.username}</Text>
              </View>
              {!r.worker.active ? <Pill label="INACTIVE" /> : r.onShift ? <Pill label="ON SHIFT" tone="success" icon="clock" /> : <Pill label="OFF" />}
            </Row>
            <View style={[styles.stats, { backgroundColor: c.background }]}>
              <Stat label="Rate" value={`${inr(r.worker.hourly_rate)}/h`} />
              <Stat label="Hours today" value={r.hours.toFixed(2)} />
              <Stat label="Pay today" value={inr(r.earned)} />
            </View>
            <Row>
              <Button label="Edit worker" icon="edit-2" small variant="soft" onPress={() => setEditing(r.worker)} style={{ flex: 1 }} />
              <Button
                label={r.worker.active ? 'Deactivate' : 'Reactivate'}
                icon={r.worker.active ? 'user-x' : 'user-check'}
                small
                variant={r.worker.active ? 'danger' : 'ghost'}
                onPress={() => toggle(r.worker)}
                style={{ flex: 1 }}
              />
            </Row>
          </Card>
        ))
      )}

      <SectionTitle title="Shift photos" action="Review all" onAction={() => go('/photos')} />
      {photos.loading ? null : photos.error ? (
        <ErrorState message={photos.error} onRetry={photos.refetch} />
      ) : !photos.data?.length ? (
        <Empty icon="camera" title="No photos yet" body="Clock-in and hourly photos from workers land here for review." />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {photos.data.slice(0, 10).map((p) => {
            const st = photoStatusLabel(p);
            return (
              <Tap key={String(p.id)} onPress={() => go('/photos')} style={[styles.thumbCard, { backgroundColor: c.card, borderColor: c.border }]}>
                <PhotoImage photo={p} style={styles.thumb} />
                <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }} numberOfLines={1}>
                  {p.worker.split(' ')[0]} · {timeLabel(p.takenAt)}
                </Text>
                <Pill label={st.label} tone={st.tone} />
              </Tap>
            );
          })}
        </ScrollView>
      )}

      <AddWorkerSheet visible={adding} onClose={() => setAdding(false)} />
      <WorkerEditSheet worker={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function OwnerClock() {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const pay = useMySalary();
  const [busy, setBusy] = useState(false);
  const on = !!pay.data?.on_shift;
  const act = async () => {
    setBusy(true);
    const r = on ? await s.clockOut() : await s.clockIn();
    setBusy(false);
    notify(r.message, r.tone ?? (r.ok ? 'success' : 'warning'));
  };
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Feather name="clock" size={20} color={on ? c.success : c.mutedForeground} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.s, color: c.foreground }}>My own shift</Text>
        <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
          {pay.error ? pay.error : on ? `On shift · ${(pay.data?.hours ?? 0).toFixed(2)} h today` : 'Not clocked in'}
        </Text>
      </View>
      <Button label={on ? 'Clock out' : 'Clock in'} icon={on ? 'log-out' : 'log-in'} small variant={on ? 'danger' : 'soft'} onPress={act} loading={busy} disabled={pay.loading} testID="owner-clock" />
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>{label}</Text>
      <Text style={{ fontFamily: serif, fontSize: 18, color: c.foreground }}>{value}</Text>
    </View>
  );
}

function AddWorkerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = useShop();
  const { notify } = useFeedback();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rate, setRate] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter their name.';
    if (!/^[a-z0-9._-]{3,30}$/.test(username.trim())) e.username = '3-30 lowercase letters, numbers, dot, dash.';
    if (password.length < 4) e.password = 'At least 4 characters.';
    const r = rate === '' ? 0 : Number(rate);
    if (!Number.isFinite(r) || r < 0 || r > 10000) e.rate = 'Enter a rate between 0 and 10,000.';
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const res = await s.addWorker({ name: name.trim(), username: username.trim(), password, hourly_rate: r });
    setBusy(false);
    notify(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      setName('');
      setUsername('');
      setPassword('');
      setRate('');
      onClose();
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Add worker">
      <Field label="Full name" value={name} onChangeText={setName} error={errs.name} placeholder="Sunil Patil" />
      <Field label="Username" value={username} onChangeText={(t) => setUsername(t.toLowerCase())} autoCapitalize="none" error={errs.username} placeholder="sunil" />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        error={errs.password}
        hint={s.mode === 'demo' ? 'Demo: the password is not stored anywhere.' : 'Sent once to your server. Not saved on this phone.'}
      />
      <Field label="Hourly rate (₹)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" error={errs.rate} placeholder="85" />
      <Button label="Add worker" icon="user-plus" onPress={submit} loading={busy} testID="add-worker-submit" />
    </Sheet>
  );
}

function WorkerEditSheet({ worker, onClose }: { worker: Worker | null; onClose: () => void }) {
  const s = useShop();
  const { notify } = useFeedback();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [rate, setRate] = useState('');
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!worker) return;
    setName(worker.name);
    setUsername(worker.username);
    setRate(String(worker.hourly_rate));
    setPassword('');
    setErrs({});
  }, [worker?.id]);

  const save = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter their name.';
    if (!/^[a-z0-9._-]{3,30}$/.test(username.trim())) e.username = '3-30 lowercase letters, numbers, dot, dash.';
    const r = Number(rate);
    if (rate.trim() === '' || !Number.isFinite(r) || r < 0 || r > 10000) e.rate = 'Enter a rate between 0 and 10,000.';
    if (password && password.length < 4) e.password = 'At least 4 characters.';
    setErrs(e);
    if (Object.keys(e).length || !worker) return;
    setBusy(true);
    const res = await s.updateWorker(worker.id, {
      name: name.trim(),
      username: username.trim(),
      hourly_rate: r,
      ...(password ? { new_password: password } : {}),
    });
    setBusy(false);
    notify(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      setPassword('');
      onClose();
    }
  };

  return (
    <Sheet visible={!!worker} onClose={onClose} title="Edit worker">
      <Field label="Full name" value={name} onChangeText={setName} error={errs.name} placeholder="Worker name" />
      <Field label="Username" value={username} onChangeText={(t) => setUsername(t.toLowerCase())} autoCapitalize="none" error={errs.username} />
      <Field label="Hourly rate (₹)" value={rate} onChangeText={setRate} keyboardType="decimal-pad" error={errs.rate} hint="Applies to hours already worked today too." />
      {s.mode === 'live' ? (
        <Field
          label="New password (optional)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          error={errs.password}
          hint="Leave blank to keep the current password."
        />
      ) : null}
      <Button label="Save worker" icon="check" onPress={save} loading={busy} />
    </Sheet>
  );
}

function MyShift() {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const pay = useMySalary();
  const photo = usePhotoState();
  const { capture, busy: shooting, stage } = usePhotoCapture();
  const [lens, setLens] = useState<'front' | 'back'>('front');
  const cameraOptions = (
    <View style={{ gap: 8 }}>
      <Row style={{ gap: 8 }}>
        {(['front', 'back'] as const).map(side => (
          <Button key={side} testID={'lens-' + side} style={{ flex: 1 }}
            label={side === 'front' ? 'Front' : 'Back'}
            icon={side === 'front' ? 'user' : 'camera'}
            variant={lens === side ? 'primary' : 'soft'} disabled={shooting}
            onPress={() => setLens(side)} />
        ))}
      </Row>
      <Text accessibilityLiveRegion="polite" style={{ color: c.mutedForeground, fontFamily: F.m, fontSize: 13 }}>
        {stage || 'Choose a camera. Review the photo and GPS before saving. No background tracking.'}
      </Text>
    </View>
  );
  const [busy, setBusy] = useState<'in' | 'out' | null>(null);
  const on = !!pay.data?.on_shift;

  const doClock = async (kind: 'in' | 'out') => {
    setBusy(kind);
    const r = kind === 'in' ? await s.clockIn() : await s.clockOut();
    setBusy(null);
    notify(r.message, r.tone ?? (r.ok ? 'success' : 'warning'));
  };

  const refetch = () => {
    pay.refetch();
    photo.refetch();
  };

  return (
    <Screen kicker={s.me.name} title="My shift" right={<ModeBadge />} onRefresh={refetch} refreshing={pay.refreshing} testID="my-shift">
      {pay.loading || photo.loading ? (
        <SkeletonBlock />
      ) : pay.error || photo.error ? (
        <ErrorState message={(pay.error ?? photo.error) as string} onRetry={refetch} />
      ) : (
        <>
          <View style={[styles.clock, { backgroundColor: on ? c.ink : c.card, borderColor: on ? c.ink : c.border }]}>
            <Pill label={on ? 'ON SHIFT' : 'OFF SHIFT'} tone={on ? 'accent' : 'neutral'} icon="clock" />
            <Text style={{ fontFamily: serif, fontSize: 44, color: on ? c.primaryForeground : c.foreground }}>{(pay.data?.hours ?? 0).toFixed(2)} h</Text>
            <Text style={{ fontFamily: F.m, color: on ? c.primaryForeground : c.mutedForeground, opacity: 0.8 }}>
              {inr(pay.data?.earned ?? 0)} earned today at {inr(pay.data?.rate ?? 0)}/h
            </Text>
          </View>

          {!on ? (
            <Card style={{ gap: 12 }}>
              <Text style={{ fontFamily: F.b, color: c.foreground, fontSize: 15 }}>Start your shift</Text>
              <Step n={1} text="Take a clock-in photo at the counter (camera + GPS)." />
              <Step n={2} text="Clock in within 10 minutes of the photo." />
              {cameraOptions}
              <Button label="Take clock-in photo" icon="camera" variant="accent" onPress={() => capture('clockin', lens)} disabled={!!busy} loading={shooting} testID="clockin-photo" />
              <Button label="Clock in" icon="log-in" onPress={() => doClock('in')} disabled={shooting} loading={busy === 'in'} testID="clock-in" />
            </Card>
          ) : (
            <>
              <Card style={{ gap: 10, borderColor: photo.data?.due ? c.accent : c.border, borderWidth: photo.data?.due ? 2 : 1 }}>
                <Row>
                  <Feather name="camera" size={18} color={photo.data?.due ? c.warning : c.success} />
                  <Text style={{ flex: 1, fontFamily: F.b, color: c.foreground, fontSize: 15 }}>
                    {photo.data?.due ? 'Hourly photo due now' : `Next photo in ${photo.data?.minutes_left ?? 0} min`}
                  </Text>
                </Row>
                <Text style={{ fontFamily: F.r, color: c.mutedForeground, fontSize: 13 }}>
                  Last accepted photo {agoLabel(photo.data?.minutes_since)}. One photo every {photo.data?.interval_min ?? 60} minutes.
                </Text>
                {cameraOptions}
                <Button
                  label="Take hourly photo"
                  icon="camera"
                  variant={photo.data?.due ? 'accent' : 'soft'}
                  onPress={() => capture('hourly', lens)}
                  disabled={!!busy} loading={shooting}
                  testID="hourly-photo"
                />
              </Card>
              <Button label="Clock out" icon="log-out" variant="danger" onPress={() => doClock('out')} disabled={shooting} loading={busy === 'out'} testID="clock-out" />
            </>
          )}
          {s.mode === 'demo' ? (
            <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, textAlign: 'center', lineHeight: 18 }}>
              Demo worker preview. Photos use your real camera and GPS but are stored on this phone and marked unverified. Only a connected server can verify location.
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  const c = useColors();
  return (
    <Row>
      <View style={[styles.step, { backgroundColor: c.primarySoft }]}>
        <Text style={{ fontFamily: F.b, color: c.primary, fontSize: 12 }}>{n}</Text>
      </View>
      <Text style={{ flex: 1, fontFamily: F.r, color: c.foreground, fontSize: 14 }}>{text}</Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', borderRadius: 12, padding: 12, gap: 8 },
  thumbCard: { width: 128, borderWidth: 1, borderRadius: 16, padding: 8, gap: 6 },
  thumb: { width: '100%', height: 110, borderRadius: 10, overflow: 'hidden' },
  clock: { borderRadius: 24, padding: 22, gap: 6, borderWidth: 1 },
  step: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
