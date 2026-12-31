import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

type WeatherPoint = {
  temperature: number;
  code: number;
  time: string;
};

type Forecast = {
  place: string;
  country: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  precipitation: number;
  code: number;
  hourly: WeatherPoint[];
  daily: (WeatherPoint & { low: number })[];
};

type WidgetId = 'hourly' | 'week' | 'details';
type ThemeId = 'midnight' | 'lavender' | 'sunset';
type WeatherWidget = { id: WidgetId; label: string; description: string };

const THEMES: Record<
  ThemeId,
  { name: string; background: string; card: string; accent: string; muted: string }
> = {
  midnight: {
    name: 'Midnight',
    background: '#0B1020',
    card: '#171F35',
    accent: '#A8B8FF',
    muted: '#A6B0C8',
  },
  lavender: {
    name: 'Lavender',
    background: '#19152D',
    card: '#28213F',
    accent: '#D4B8FF',
    muted: '#C0B6D6',
  },
  sunset: {
    name: 'Sunset',
    background: '#23151A',
    card: '#352127',
    accent: '#FFB58D',
    muted: '#D7B8AD',
  },
};

const WIDGETS: WeatherWidget[] = [
  { id: 'hourly', label: 'Hourly forecast', description: 'The next hours at a glance' },
  { id: 'week', label: '5-day forecast', description: 'Plan the week ahead' },
  { id: 'details', label: 'Weather details', description: 'Wind, humidity, and more' },
];

const WEATHER_CODES: Record<number, { label: string; icon: string }> = {
  0: { label: 'Clear sky', icon: '☀️' },
  1: { label: 'Mostly clear', icon: '🌤️' },
  2: { label: 'Partly cloudy', icon: '⛅' },
  3: { label: 'Overcast', icon: '☁️' },
  45: { label: 'Foggy', icon: '🌫️' },
  48: { label: 'Rime fog', icon: '🌫️' },
  51: { label: 'Light drizzle', icon: '🌦️' },
  53: { label: 'Drizzle', icon: '🌦️' },
  55: { label: 'Heavy drizzle', icon: '🌧️' },
  61: { label: 'Light rain', icon: '🌦️' },
  63: { label: 'Rain', icon: '🌧️' },
  65: { label: 'Heavy rain', icon: '🌧️' },
  71: { label: 'Light snow', icon: '🌨️' },
  73: { label: 'Snow', icon: '❄️' },
  75: { label: 'Heavy snow', icon: '❄️' },
  80: { label: 'Rain showers', icon: '🌦️' },
  81: { label: 'Rain showers', icon: '🌧️' },
  82: { label: 'Heavy showers', icon: '⛈️' },
  95: { label: 'Thunderstorm', icon: '⛈️' },
  96: { label: 'Thunderstorm', icon: '⛈️' },
  99: { label: 'Thunderstorm', icon: '⛈️' },
};

function weatherFor(code: number) {
  return WEATHER_CODES[code] ?? { label: 'Changing conditions', icon: '🌤️' };
}

function formatHour(value: string) {
  const hour = Number(value.slice(-5, -3));
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
}

function formatDay(value: string, index: number) {
  return index === 0
    ? 'Today'
    : new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: 'short' });
}

async function fetchForecast(query: string): Promise<Forecast> {
  const placesResponse = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`,
  );
  if (!placesResponse.ok) {
    throw new Error('Could not search for that place. Check your connection and try again.');
  }

  const places = (await placesResponse.json()) as {
    results?: {
      name: string;
      country?: string;
      latitude: number;
      longitude: number;
    }[];
  };
  const place = places.results?.[0];
  if (!place) {
    throw new Error(`We couldn't find "${query}". Try another city name.`);
  }

  const weatherResponse = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`,
  );
  if (!weatherResponse.ok) {
    throw new Error('Weather data is unavailable right now. Please try again.');
  }

  const data = (await weatherResponse.json()) as {
    current: {
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      precipitation: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    hourly: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
    };
  };

  return {
    place: place.name,
    country: place.country ?? '',
    temperature: data.current.temperature_2m,
    feelsLike: data.current.apparent_temperature,
    humidity: data.current.relative_humidity_2m,
    wind: data.current.wind_speed_10m,
    precipitation: data.current.precipitation,
    code: data.current.weather_code,
    hourly: data.hourly.time
      .map((time, index) => ({
        time,
        temperature: data.hourly.temperature_2m[index],
        code: data.hourly.weather_code[index],
      }))
      .filter(({ time }) => new Date(time).getTime() >= Date.now())
      .slice(0, 8),
    daily: data.daily.time.map((time, index) => ({
      time,
      code: data.daily.weather_code[index],
      temperature: data.daily.temperature_2m_max[index],
      low: data.daily.temperature_2m_min[index],
    })),
  };
}

export default function App() {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [query, setQuery] = useState('London');
  const [searchRequest, setSearchRequest] = useState({ city: 'London', id: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [themeId, setThemeId] = useState<ThemeId>('midnight');
  const [visibleWidgets, setVisibleWidgets] = useState<WidgetId[]>([
    'hourly',
    'week',
    'details',
  ]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [fahrenheit, setFahrenheit] = useState(false);

  const theme = THEMES[themeId];
  const styles = useMemo(() => createStyles(theme), [theme]);

  const loadWeather = (city: string) => {
    const trimmedCity = city.trim();
    if (!trimmedCity) {
      setError('Enter a city to see its weather.');
      return;
    }

    setLoading(true);
    setError('');
    setSearchRequest((current) => ({ city: trimmedCity, id: current.id + 1 }));
  };

  useEffect(() => {
    let active = true;
    void fetchForecast(searchRequest.city)
      .then((nextForecast) => {
        if (!active) return;
        setForecast(nextForecast);
        setQuery(nextForecast.place);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Something went wrong while loading weather.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchRequest]);

  const displayTemperature = (celsius: number) =>
    `${Math.round(fahrenheit ? (celsius * 9) / 5 + 32 : celsius)}°`;

  const toggleWidget = (id: WidgetId) => {
    setVisibleWidgets((current) =>
      current.includes(id) ? current.filter((widget) => widget !== id) : [...current, id],
    );
  };

  const moveWidget = (index: number, direction: -1 | 1) => {
    setVisibleWidgets((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  };

  const currentCondition = forecast ? weatherFor(forecast.code) : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>COSTUMWEATHER</Text>
            <Text style={styles.tagline}>A forecast that feels like yours</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Customize your weather dashboard"
            onPress={() => setEditorOpen(true)}
            style={styles.editButton}
          >
            <Text style={styles.editButtonText}>✎  Design</Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel="Search city"
            autoCapitalize="words"
            onChangeText={setQuery}
            onSubmitEditing={() => void loadWeather(query)}
            placeholder="Search a city"
            placeholderTextColor={theme.muted}
            returnKeyType="search"
            style={styles.searchInput}
            value={query}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadWeather(query)}
            style={styles.searchButton}
          >
            <Text style={styles.searchButtonText}>Go</Text>
          </Pressable>
        </View>

        {loading && !forecast ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={styles.mutedText}>Finding your forecast...</Text>
          </View>
        ) : forecast && currentCondition ? (
          <>
            <View style={styles.hero}>
              <View style={styles.locationRow}>
                <View>
                  <Text style={styles.location}>
                    {forecast.place}
                    {forecast.country ? `, ${forecast.country}` : ''}
                  </Text>
                  <Text style={styles.condition}>{currentCondition.label}</Text>
                </View>
                <Text style={styles.heroIcon}>{currentCondition.icon}</Text>
              </View>
              <View style={styles.temperatureRow}>
                <Text style={styles.temperature}>
                  {displayTemperature(forecast.temperature)}
                </Text>
                <View style={styles.unitToggle}>
                  <Pressable onPress={() => setFahrenheit(false)}>
                    <Text style={!fahrenheit ? styles.unitActive : styles.unitInactive}>
                      °C
                    </Text>
                  </Pressable>
                  <Text style={styles.unitDivider}>/</Text>
                  <Pressable onPress={() => setFahrenheit(true)}>
                    <Text style={fahrenheit ? styles.unitActive : styles.unitInactive}>
                      °F
                    </Text>
                  </Pressable>
                </View>
              </View>
              <Text style={styles.feelsLike}>
                Feels like {displayTemperature(forecast.feelsLike)}
              </Text>
              {loading ? (
                <View style={styles.refreshing}>
                  <ActivityIndicator color={theme.accent} size="small" />
                  <Text style={styles.mutedText}>Updating...</Text>
                </View>
              ) : null}
            </View>

            {error ? (
              <View accessibilityRole="alert" style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {visibleWidgets.map((widgetId) => {
              if (widgetId === 'hourly') {
                return (
                  <View key={widgetId} style={styles.card}>
                    <View style={styles.sectionHeading}>
                      <Text style={styles.sectionTitle}>Next hours</Text>
                      <Text style={styles.sectionHint}>HOURLY</Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.hourlyList}
                    >
                      {forecast.hourly.map((hour) => {
                        const condition = weatherFor(hour.code);
                        return (
                          <View key={hour.time} style={styles.hourItem}>
                            <Text style={styles.hourLabel}>{formatHour(hour.time)}</Text>
                            <Text style={styles.hourIcon}>{condition.icon}</Text>
                            <Text style={styles.hourTemperature}>
                              {displayTemperature(hour.temperature)}
                            </Text>
                          </View>
                        );
                      })}
                    </ScrollView>
                  </View>
                );
              }

              if (widgetId === 'week') {
                return (
                  <View key={widgetId} style={styles.card}>
                    <View style={styles.sectionHeading}>
                      <Text style={styles.sectionTitle}>The week ahead</Text>
                      <Text style={styles.sectionHint}>5 DAYS</Text>
                    </View>
                    {forecast.daily.map((day, index) => {
                      const condition = weatherFor(day.code);
                      return (
                        <View key={day.time} style={styles.dayRow}>
                          <Text style={styles.dayName}>{formatDay(day.time, index)}</Text>
                          <Text style={styles.dayIcon}>{condition.icon}</Text>
                          <View style={styles.dayTemperatures}>
                            <Text style={styles.dayLow}>{displayTemperature(day.low)}</Text>
                            <Text style={styles.dayHigh}>
                              {displayTemperature(day.temperature)}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                );
              }

              return (
                <View key={widgetId} style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.sectionTitle}>Weather details</Text>
                    <Text style={styles.sectionHint}>RIGHT NOW</Text>
                  </View>
                  <View style={styles.detailsGrid}>
                    <Detail
                      label="Humidity"
                      value={`${Math.round(forecast.humidity)}%`}
                      styles={styles}
                    />
                    <Detail
                      label="Wind"
                      value={`${Math.round(forecast.wind)} km/h`}
                      styles={styles}
                    />
                    <Detail
                      label="Feels like"
                      value={displayTemperature(forecast.feelsLike)}
                      styles={styles}
                    />
                    <Detail
                      label="Precipitation"
                      value={`${forecast.precipitation} mm`}
                      styles={styles}
                    />
                  </View>
                </View>
              );
            })}
          </>
        ) : null}

        {error && !forecast ? (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void loadWeather(query)} style={styles.retryButton}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.attribution}>Weather data by Open-Meteo</Text>
      </ScrollView>

      <Modal
        animationType="slide"
        onRequestClose={() => setEditorOpen(false)}
        transparent
        visible={editorOpen}
      >
        <View style={styles.modalScrim}>
          <View style={styles.editor}>
            <View style={styles.editorHeading}>
              <View>
                <Text style={styles.editorTitle}>Make it yours</Text>
                <Text style={styles.editorSubtitle}>Shape your weather dashboard</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close design editor"
                onPress={() => setEditorOpen(false)}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </Pressable>
            </View>

            <Text style={styles.editorSection}>COLOR THEME</Text>
            <View style={styles.themeRow}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: themeId === id }}
                  key={id}
                  onPress={() => setThemeId(id)}
                  style={[
                    styles.themeChoice,
                    { backgroundColor: THEMES[id].background },
                    themeId === id && styles.themeSelected,
                  ]}
                >
                  <View style={[styles.themeSwatch, { backgroundColor: THEMES[id].accent }]} />
                  <Text style={styles.themeName}>{THEMES[id].name}</Text>
                  {themeId === id ? <Text style={styles.themeCheck}>✓</Text> : null}
                </Pressable>
              ))}
            </View>

            <Text style={styles.editorSection}>YOUR WIDGETS</Text>
            <Text style={styles.editorHelp}>
              Show the cards you want, then use the arrows to arrange them.
            </Text>
            {WIDGETS.map(({ id, label, description }) => {
              const index = visibleWidgets.indexOf(id);
              const enabled = index !== -1;
              return (
                <View key={id} style={styles.widgetRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: enabled }}
                    onPress={() => toggleWidget(id)}
                    style={[styles.checkbox, enabled && styles.checkboxChecked]}
                  >
                    <Text style={styles.checkboxMark}>{enabled ? '✓' : ''}</Text>
                  </Pressable>
                  <View style={styles.widgetCopy}>
                    <Text style={styles.widgetLabel}>{label}</Text>
                    <Text style={styles.widgetDescription}>{description}</Text>
                  </View>
                  <View style={styles.moveButtons}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${label} up`}
                      disabled={!enabled || index === 0}
                      onPress={() => moveWidget(index, -1)}
                      style={styles.moveButton}
                    >
                      <Text style={styles.moveButtonText}>↑</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${label} down`}
                      disabled={!enabled || index === visibleWidgets.length - 1}
                      onPress={() => moveWidget(index, 1)}
                      style={styles.moveButton}
                    >
                      <Text style={styles.moveButtonText}>↓</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
            <Pressable onPress={() => setEditorOpen(false)} style={styles.doneButton}>
              <Text style={styles.doneButtonText}>Done designing</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Detail({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.detailItem}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function createStyles(theme: (typeof THEMES)[ThemeId]) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    page: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 44 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 22,
    },
    brand: { color: theme.accent, fontSize: 12, fontWeight: '800', letterSpacing: 2.1 },
    tagline: { color: theme.muted, fontSize: 12, marginTop: 5 },
    editButton: {
      backgroundColor: theme.card,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    editButtonText: { color: theme.accent, fontSize: 13, fontWeight: '700' },
    searchRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
    searchInput: {
      flex: 1,
      minHeight: 48,
      borderRadius: 15,
      backgroundColor: theme.card,
      color: '#FFFFFF',
      paddingHorizontal: 16,
      fontSize: 15,
    },
    searchButton: {
      minWidth: 54,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 15,
      backgroundColor: theme.accent,
    },
    searchButtonText: { color: theme.background, fontSize: 14, fontWeight: '800' },
    loadingState: { minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: 14 },
    hero: {
      backgroundColor: theme.card,
      borderRadius: 26,
      padding: 22,
      marginBottom: 16,
      overflow: 'hidden',
    },
    locationRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    location: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
    condition: { color: theme.muted, marginTop: 4, fontSize: 14 },
    heroIcon: { fontSize: 48 },
    temperatureRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 6 },
    temperature: { color: '#FFFFFF', fontSize: 76, fontWeight: '300', letterSpacing: -5 },
    unitToggle: { flexDirection: 'row', alignItems: 'center', marginTop: 17, marginLeft: 12 },
    unitActive: { color: theme.accent, fontSize: 14, fontWeight: '800' },
    unitInactive: { color: theme.muted, fontSize: 14 },
    unitDivider: { color: theme.muted, paddingHorizontal: 5 },
    feelsLike: { color: theme.muted, marginTop: -6, fontSize: 13 },
    refreshing: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
    card: { backgroundColor: theme.card, borderRadius: 22, padding: 18, marginBottom: 14 },
    sectionHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
    sectionHint: { color: theme.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
    hourlyList: { gap: 23, paddingRight: 6 },
    hourItem: { minWidth: 42, alignItems: 'center', gap: 10 },
    hourLabel: { color: theme.muted, fontSize: 12 },
    hourIcon: { fontSize: 22 },
    hourTemperature: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
    dayRow: { flexDirection: 'row', alignItems: 'center', minHeight: 42 },
    dayName: { color: '#FFFFFF', flex: 1, fontSize: 14 },
    dayIcon: { fontSize: 18, width: 42, textAlign: 'center' },
    dayTemperatures: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, width: 92 },
    dayLow: { color: theme.muted, fontSize: 14 },
    dayHigh: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
    detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 19 },
    detailItem: { width: '50%' },
    detailLabel: { color: theme.muted, fontSize: 12, marginBottom: 5 },
    detailValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '600' },
    mutedText: { color: theme.muted, fontSize: 13 },
    errorBox: {
      backgroundColor: '#482A33',
      borderRadius: 16,
      padding: 16,
      marginBottom: 14,
      gap: 10,
    },
    errorText: { color: '#FFD0D8', fontSize: 14, lineHeight: 20 },
    retryButton: { alignSelf: 'flex-start', paddingVertical: 5 },
    retryText: { color: '#FFFFFF', fontWeight: '700' },
    attribution: { color: theme.muted, fontSize: 11, textAlign: 'center', marginTop: 6 },
    modalScrim: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(2, 5, 14, 0.68)',
    },
    editor: {
      backgroundColor: theme.background,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 22,
      paddingTop: 26,
      paddingBottom: 30,
    },
    editorHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 26,
    },
    editorTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
    editorSubtitle: { color: theme.muted, fontSize: 13, marginTop: 5 },
    closeButton: {
      backgroundColor: theme.card,
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeButtonText: { color: '#FFFFFF', fontSize: 25, lineHeight: 28 },
    editorSection: { color: theme.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
    themeRow: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 25 },
    themeChoice: {
      flex: 1,
      minHeight: 67,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      borderRadius: 14,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    themeSelected: { borderColor: theme.accent, borderWidth: 2 },
    themeSwatch: { width: 15, height: 15, borderRadius: 8, marginBottom: 6 },
    themeName: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
    themeCheck: {
      color: theme.accent,
      fontSize: 13,
      fontWeight: '800',
      position: 'absolute',
      right: 9,
      top: 9,
    },
    editorHelp: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 7, marginBottom: 8 },
    widgetRow: {
      minHeight: 61,
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: 'rgba(255,255,255,0.10)',
    },
    checkbox: {
      width: 21,
      height: 21,
      borderWidth: 1,
      borderColor: theme.muted,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: { backgroundColor: theme.accent, borderColor: theme.accent },
    checkboxMark: { color: theme.background, fontSize: 14, fontWeight: '900' },
    widgetCopy: { flex: 1, marginLeft: 12 },
    widgetLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
    widgetDescription: { color: theme.muted, fontSize: 11, marginTop: 3 },
    moveButtons: { flexDirection: 'row', gap: 6 },
    moveButton: {
      width: 30,
      height: 30,
      borderRadius: 9,
      backgroundColor: theme.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moveButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
    doneButton: {
      minHeight: 48,
      borderRadius: 15,
      backgroundColor: theme.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 22,
    },
    doneButtonText: { color: theme.background, fontSize: 14, fontWeight: '800' },
  });
}
