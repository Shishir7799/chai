import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

import { useFeedback } from '@/components/Feedback';
import { Button, Card, F, Field, Row, serif } from '@/components/ui';
import { normalizeServerUrl, useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';

export default function ConnectScreen() {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const [url, setUrl] = useState(s.account?.serverUrl ?? '');
  const [username, setUsername] = useState(s.account?.username ?? '');
  const [password, setPassword] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!normalizeServerUrl(url)) e.url = 'Use the full https:// address of your Chai Shop Manager server.';
    if (!username.trim()) e.username = 'Enter your username.';
    if (!password) e.password = 'Enter your password.';
    setErrs(e);
    setFormErr(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    const r = await s.login(url, username, password);
    setBusy(false);
    setPassword('');
    if (!r.ok) return setFormErr(r.message);
    notify(r.message, 'success');
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ fontFamily: serif, fontSize: 28, color: c.foreground }}>Your shop's own server</Text>
      <Text style={{ fontFamily: F.r, fontSize: 14, color: c.mutedForeground, lineHeight: 20 }}>
        Sign in to the Chai Shop Manager server you already run. This app does not host your data; it talks to that server directly. Nothing is connected until you sign in.
      </Text>
      <Field
        label="Server address"
        value={url}
        onChangeText={setUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="https://"
        error={errs.url}
        testID="server-url"
      />
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} error={errs.username} testID="username" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry error={errs.password} onSubmitEditing={submit} testID="password" />
      {formErr ? (
        <Row style={{ backgroundColor: c.destructiveSoft, padding: 12, borderRadius: 12 }}>
          <Feather name="alert-circle" size={18} color={c.destructive} />
          <Text style={{ flex: 1, fontFamily: F.m, color: c.destructive }}>{formErr}</Text>
        </Row>
      ) : null}
      <Button label="Sign in" icon="log-in" onPress={submit} loading={busy} testID="login-submit" />
      <Card style={{ gap: 8 }}>
        <Row>
          <Feather name="shield" size={16} color={c.primary} />
          <Text style={{ fontFamily: F.s, color: c.foreground }}>How sign-in works</Text>
        </Row>
        <View style={{ gap: 4 }}>
          {[
            'Your password goes once to your server’s /login and is never saved on this phone.',
            'Your session is kept in the phone’s secure storage (this browser tab on web) so the counter keeps working offline after a restart. Signing out erases it.',
            'Sales recorded offline are kept per account on this phone and sent with their original time.',
            'Owner or worker access comes from your server account, not from this app.',
          ].map((t) => (
            <Text key={t} style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, lineHeight: 19 }}>
              · {t}
            </Text>
          ))}
        </View>
      </Card>
    </KeyboardAwareScrollViewCompat>
  );
}
