import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'

describe('Yjs collaborative document merge behavior', () => {
  it('converges when two users edit the same position before receiving each other updates', () => {
    const server = new Y.Doc()
    const initialText = server.getText('shared-content')
    initialText.insert(0, 'Plan')

    const firstUser = new Y.Doc()
    const secondUser = new Y.Doc()
    Y.applyUpdate(firstUser, Y.encodeStateAsUpdate(server))
    Y.applyUpdate(secondUser, Y.encodeStateAsUpdate(server))

    const firstUpdates = []
    const secondUpdates = []
    firstUser.on('update', update => firstUpdates.push(update))
    secondUser.on('update', update => secondUpdates.push(update))

    firstUser.getText('shared-content').insert(4, ' together')
    secondUser.getText('shared-content').insert(4, ' well')

    for (const update of firstUpdates) Y.applyUpdate(secondUser, update)
    for (const update of secondUpdates) Y.applyUpdate(firstUser, update)

    expect(firstUser.getText('shared-content').toString()).toBe(secondUser.getText('shared-content').toString())
    expect(firstUser.getText('shared-content').toString()).toContain('Plan')
    expect(firstUser.getText('shared-content').toString()).toContain(' together')
    expect(firstUser.getText('shared-content').toString()).toContain(' well')

    firstUser.destroy()
    secondUser.destroy()
    server.destroy()
  })

  it('accepts duplicate updates idempotently and gives a late joiner the merged document', () => {
    const author = new Y.Doc()
    author.getText('shared-content').insert(0, 'Shared')
    const update = Y.encodeStateAsUpdate(author)

    const server = new Y.Doc()
    Y.applyUpdate(server, update)
    Y.applyUpdate(server, update)

    const lateUser = new Y.Doc()
    Y.applyUpdate(lateUser, Y.encodeStateAsUpdate(server))

    expect(server.getText('shared-content').toString()).toBe('Shared')
    expect(lateUser.getText('shared-content').toString()).toBe('Shared')

    author.destroy()
    server.destroy()
    lateUser.destroy()
  })
})
