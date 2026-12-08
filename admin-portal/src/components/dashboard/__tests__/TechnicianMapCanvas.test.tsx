import React from 'react';
import { render, screen } from '@testing-library/react';
import { TechnicianMapCanvas } from '../TechnicianMapCanvas';

describe('TechnicianMapCanvas', () => {
  it('calls map resize on load when there are no technicians or jobs', () => {
    const resize = jest.fn();
    const fitBounds = jest.fn();

    const MockMap = React.forwardRef<
      { resize: () => void; fitBounds: typeof fitBounds },
      { onLoad?: () => void; children?: React.ReactNode }
    >(function MockMap({ onLoad, children }, ref) {
      React.useImperativeHandle(ref, () => ({ resize, fitBounds }));
      React.useEffect(() => {
        onLoad?.();
      }, [onLoad]);
      return <div data-testid="tech-map-canvas">{children}</div>;
    });

    const lib = {
      Map: MockMap,
      Marker: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
      NavigationControl: () => null,
    };

    render(
      <TechnicianMapCanvas
        lib={lib}
        mapStyle="https://example.com/style.json"
        technicians={[]}
        jobs={[]}
      />,
    );

    expect(screen.getByTestId('tech-map-canvas')).toBeInTheDocument();
    expect(resize).toHaveBeenCalled();
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it('passes onError through to Map and calls onMapLoaded from onLoad', () => {
    const resize = jest.fn();
    const onError = jest.fn();
    const onMapLoaded = jest.fn();
    const captured = { onError: undefined as ((e: unknown) => void) | undefined };

    const MockMap = React.forwardRef<
      { resize: () => void; fitBounds: () => void },
      { onLoad?: () => void; onError?: (e: unknown) => void; children?: React.ReactNode }
    >(function MockMap({ onLoad, onError: mapOnError, children }, ref) {
      React.useImperativeHandle(ref, () => ({ resize, fitBounds: jest.fn() }));
      React.useEffect(() => {
        captured.onError = mapOnError;
        onLoad?.();
      }, [onLoad, mapOnError]);
      return <div data-testid="tech-map-canvas">{children}</div>;
    });

    const lib = {
      Map: MockMap,
      Marker: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
      NavigationControl: () => null,
    };

    render(
      <TechnicianMapCanvas
        lib={lib}
        mapStyle="mapbox://styles/mapbox/streets-v12"
        mapboxAccessToken="pk.e2e-stub-token-not-real"
        technicians={[]}
        jobs={[]}
        onError={onError}
        onMapLoaded={onMapLoaded}
      />,
    );

    expect(onMapLoaded).toHaveBeenCalledTimes(1);
    expect(captured.onError).toBe(onError);
    captured.onError?.({ status: 401 });
    expect(onError).toHaveBeenCalledWith({ status: 401 });
  });
});
