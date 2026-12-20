import BareKit
import Foundation

final class CapyWorkletHost: @unchecked Sendable {
  private let memoryLimit: Int
  private let dropAbove: Int
  private let onReadable: () -> Void
  private let outgoing: AsyncStream<Data>
  private let sending: AsyncStream<Data>.Continuation

  private let lock = NSLock()
  private var worklet: Worklet?
  private var ipc: IPC?
  private var queued = 0
  private var dropped = false
  private var suspended = false
  private var ended = false
  private var closed = false
  private var incoming = Data()
  private var told = false

  init(memoryLimit: UInt, dropAbove: UInt, onReadable: @escaping () -> Void) {
    self.memoryLimit = Int(memoryLimit)
    self.dropAbove = Int(dropAbove)
    self.onReadable = onReadable
    (outgoing, sending) = AsyncStream.makeStream(of: Data.self)
  }

  func start(filename: String, source: String, arguments: [String]) throws {
    if locked({ ended }) { return }
    let worklet = try Worklet(options: Worklet.Options(memoryLimit: memoryLimit))
    let ipc = try IPC(worklet: worklet)
    try worklet.start(filename, source: Data(source.utf8), arguments: arguments)
    let kept = locked { () -> Bool in
      if ended { return false }
      self.worklet = worklet
      self.ipc = ipc
      if suspended { worklet.suspend() }
      return true
    }
    if !kept {
      ipc.close()
      worklet.terminate()
      return
    }
    let outgoing = self.outgoing
    Task.detached { [weak self] in
      for await data in ipc { self?.received(data) }
      self?.closePipe()
    }
    Task.detached { [weak self] in
      for await data in outgoing {
        do {
          try await ipc.write(data)
        } catch {
          self?.closePipe()
          return
        }
        self?.locked { self?.queued -= data.count }
      }
    }
  }

  private func received(_ data: Data) {
    let tell = locked { () -> Bool in
      if ended || data.isEmpty { return false }
      incoming.append(data)
      if told { return false }
      told = true
      return true
    }
    if tell { onReadable() }
  }

  func take() -> Data? {
    locked {
      told = false
      if incoming.isEmpty { return nil }
      let data = incoming
      incoming = Data()
      return data
    }
  }

  func write(_ data: Data) {
    let send = locked { () -> Bool in
      if data.isEmpty || ended || closed { return false }
      if dropAbove > 0 && queued + data.count > dropAbove {
        if !dropped {
          dropped = true
          NSLog("capy-worklet: the worklet is behind, writes are dropped until it catches up")
        }
        return false
      }
      dropped = false
      queued += data.count
      return true
    }
    if send { sending.yield(data) }
  }

  private func closePipe() {
    let ipc = locked { () -> IPC? in
      if closed { return nil }
      closed = true
      let ipc = self.ipc
      self.ipc = nil
      return ipc
    }
    sending.finish()
    ipc?.close()
  }

  func suspend() {
    locked {
      if ended || suspended { return }
      suspended = true
      worklet?.suspend()
    }
  }

  func resume() {
    locked {
      if ended || !suspended { return }
      suspended = false
      worklet?.resume()
    }
  }

  func terminate() {
    let worklet = locked { () -> Worklet? in
      if ended { return nil }
      ended = true
      incoming = Data()
      let worklet = self.worklet
      self.worklet = nil
      return worklet
    }
    guard let worklet else { return }
    closePipe()
    worklet.terminate()
  }

  @discardableResult
  private func locked<T>(_ body: () -> T) -> T {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }
}
